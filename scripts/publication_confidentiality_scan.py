"""Pre-publication confidentiality scan (DEC-222; checklist items 1 and 4 of docs/project-memory/PUBLICATION_CONFIDENTIALITY.md).

Scans EVERYTHING a push of a commit range would send: every commit message and every line each commit ADDS (so every file version, not only the
final tree; a later deletion does not hide anything), and lists added binary files for the provenance review the checklist requires. It reports
WHERE (commit, file, line, rule) and HOW MANY -- it NEVER prints the matched text, so the scan output is itself safe to keep and to paste.

Two sources of rules:

* built in, generic: local user / drive paths, e-mail addresses, private network addresses, credential shapes (token prefixes, private-key armor),
  and common cloud-storage path fragments;
* PRIVATE, read at run time and never committed or printed: a deny-list of owner identifiers (recorder / substation / circuit / event identifiers,
  file stems, organisational names, local user names). Supply it with `--denylist FILE` (one term per line, `#` comments), with
  `--reference-config FILE` (the private `table_reference_recordings.json`: its `stem` and `label` values are used), or by pointing the environment
  variable PUBLICATION_SCAN_DENYLIST at a file. The scan refuses to run when it was given no private source unless `--no-private` is passed (so a
  forgotten deny-list is a visible decision, not a silent pass).

Usage (from the repository root):

    python scripts/publication_confidentiality_scan.py --range origin/main..HEAD --denylist <private file>
    python scripts/publication_confidentiality_scan.py --self-test

`--baseline REV` implements checklist item 6 (newly introduced exposure versus information already reachable through the public history): a private
term that already occurs in the tree of REV is reported once, as "already public in the baseline", and is not a finding; only a term ABSENT from the
baseline that appears in newly added text is a finding. Generic rules are never baselined. `HISTORICAL_ALLOWANCES` (documented in the source) suppresses individually reviewed historical false positives, each matched on full commit SHA, path, line number, exact text and rule; the scan prints how many were applied. The scanner's own source file is exempt from the generic rules only (it contains the patterns and synthetic self-test strings).

Exit status 0: no findings; 1: findings; 2: usage or environment error (including a deny-list that is missing, unreadable or empty:
a missing list is never reported as a clean scan; only an explicit --no-private scans the generic rules alone, and says so). Matching is case-insensitive for deny-list terms and respects word
boundaries only for terms of four characters or fewer (short identifiers must not match inside ordinary words).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

GENERIC_RULES: dict[str, re.Pattern[str]] = {
    "windows-user-profile-path": re.compile(r"[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s\"']+", re.I),
    "unix-home-path": re.compile(r"(?:/Users|/home)/[A-Za-z0-9._-]+/", re.I),
    "drive-absolute-path": re.compile(r"\b[A-Za-z]:\\[A-Za-z0-9 _.-]{2,}\\"),
    "cloud-storage-path": re.compile(r"OneDrive\s*-|SharePoint|Dropbox|Google Drive", re.I),
    "email-address": re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"),
    "private-network-address": re.compile(r"\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b"),
    "github-token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
    "aws-access-key": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "private-key-armor": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "credential-assignment": re.compile(r"(?i)\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*[\"']?[^\s\"',]{6,}"),
}

# strings that look like a rule hit but are the public, intended form (kept narrow and named)
# The scanner necessarily contains its own rule patterns and synthetic self-test strings; its GENERIC findings are exempt (the private deny-list still applies).
SELF_PATH = "scripts/publication_confidentiality_scan.py"
ALLOWED_EMAIL_SUFFIXES = ("noreply@anthropic.com", "@example.com", "@example.org")
BINARY_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf", ".xlsx", ".xls", ".dat", ".cfg", ".ben", ".zip", ".woff", ".woff2", ".ico", ".mp4"}

# DOCUMENTED HISTORICAL ALLOWANCES (owner-approved 2026-12-17). Each entry reviews ONE confirmed false positive and suppresses ONLY that exact finding:
# the FULL commit SHA, the file path, the rule, the added line's exact text and its line number must all match, and the rule's hit count on that line must not
# exceed `count`. Nothing else is affected: the same text in any other commit, file or line, any other rule on the same line, any extra occurrence on the line,
# and every private deny-list match all still produce findings. An applied allowance is never silent: it is counted and printed ("historical allowances applied").
# The scanner never rewrites history; the entry exists because the line is already in a reviewed, frozen commit. Do not add an entry without an owner decision.
#   0e0ce328 browser-tests/d3-s3-waveform.spec.js:97 -- a Playwright negative assertion whose regex is made only of escaped literal characters ("%{x:.6f}s");
#   its backslash sequence is not a Windows path. Corrected in the later test-only commit fb54424f (the identical substring check); the original line stays in history.
HISTORICAL_ALLOWANCES: tuple[tuple[str, str, int, str, str, int], ...] = (
    (
        "0e0ce328aff992df36369a8b48ffb743324cbeea",
        "browser-tests/d3-s3-waveform.spec.js",
        97,
        r"    expect(hover).not.toMatch(/%\{x:\.6f\}s/);",
        "drive-absolute-path",
        1,
    ),
)


def allowance_applies(sha: str, path: str, line_no: int, text: str, rule: str, count: int) -> bool:
    """True only when this exact finding is a reviewed historical false positive (see HISTORICAL_ALLOWANCES). All five identifying fields must match."""
    return any(
        (sha, path, line_no, text, rule) == entry[:5] and count <= entry[5]
        for entry in HISTORICAL_ALLOWANCES
    )


def git(*args: str) -> str:
    result = subprocess.run(["git", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} failed: {result.stderr.strip()[:200]}")
    return result.stdout


def load_denylist(paths: list[str], reference_configs: list[str]) -> list[str]:
    terms: list[str] = []
    for path in paths:
        for line in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if line and not line.startswith("#"):
                terms.append(line)
    for path in reference_configs:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        for entry in (data.get("recordings") or {}).values():
            for key in ("stem", "label"):
                value = entry.get(key)
                if isinstance(value, str) and value.strip() and not value.startswith("<"):
                    terms.append(value.strip())
    seen, unique = set(), []
    for term in terms:
        if term.lower() not in seen:
            seen.add(term.lower())
            unique.append(term)
    return unique


def terms_present_in_tree(terms: list[str], revision: str) -> set[int]:
    """Indices (0-based) of the terms that occur anywhere in the text files of the tree of `revision` (case-insensitive substring), by streaming
    `git archive` once instead of running one search per term."""
    import tarfile
    lowered = [t.lower() for t in terms]
    present: set[int] = set()
    archive = subprocess.Popen(["git", "archive", "--format=tar", revision], stdout=subprocess.PIPE)
    try:
        with tarfile.open(fileobj=archive.stdout, mode="r|") as tar:
            for member in tar:
                if not member.isfile() or member.size > 20_000_000:
                    continue
                data = tar.extractfile(member).read()
                if bytes(1) in data[:8192]:
                    continue
                text = data.decode("utf-8", errors="ignore").lower()
                for index, term in enumerate(lowered):
                    if index not in present and term in text:
                        present.add(index)
    finally:
        archive.stdout.close()
        archive.wait()
    return present


def compile_denylist(terms: list[str]) -> list[tuple[int, re.Pattern[str]]]:
    compiled = []
    for index, term in enumerate(terms):
        body = re.escape(term)
        pattern = rf"\b{body}\b" if len(term) <= 4 else body
        compiled.append((index, re.compile(pattern, re.I)))
    return compiled


def mask(text: str, deny: list[tuple[int, re.Pattern[str]]]) -> str:
    """`text` (a path or file name) with every deny-list match replaced by its rule label and every generic-rule match by its rule name, so that a private term or a
    local user name that is part of a PATH is never printed (the scan's output must be safe to keep and to paste)."""
    for index, pattern in deny:
        text = pattern.sub(f"<deny-list-term-{index + 1}>", text)
    for rule, pattern in GENERIC_RULES.items():
        text = pattern.sub(f"<{rule}>", text)
    return text


def scan_text(text: str, deny: list[tuple[int, re.Pattern[str]]], *, generic: bool = True) -> Counter:
    hits: Counter = Counter()
    for rule, pattern in (GENERIC_RULES.items() if generic else ()):
        for match in pattern.finditer(text):
            if rule == "email-address" and match.group(0).lower().endswith(ALLOWED_EMAIL_SUFFIXES):
                continue
            hits[rule] += 1
    for index, pattern in deny:
        if pattern.search(text):
            hits[f"deny-list-term-{index + 1}"] += 1            # the INDEX, never the term
    return hits


def git_bytes(*args: str) -> bytes:
    result = subprocess.run(["git", *args], capture_output=True)
    if result.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} failed: {result.stderr.decode('utf-8', 'replace').strip()[:200]}")
    return result.stdout


#: A binary-classified file is treated as text with stray NUL bytes only if it holds at most max(STRAY_NUL_MIN_ALLOWANCE, STRAY_NUL_MAX_RATIO of its bytes) NULs
#: AND the rest decodes as strict UTF-8 (genuine binary data -- images, archives, fonts -- never does).
STRAY_NUL_MAX_RATIO = 0.01
STRAY_NUL_MIN_ALLOWANCE = 16
#: Kinds of an added file version that git classifies as binary (see `assess_blob`).
KIND_TEXT_STRAY_NUL, KIND_TEXT_UTF16, KIND_BINARY, KIND_EMPTY = "text-with-stray-nul", "text-utf-16", "binary", "empty"


def assess_blob(data: bytes) -> tuple[str, str | None]:
    """What a git-binary-classified blob really is: `(kind, text)`. Text kinds return the decoded text (NULs removed for the stray-NUL kind); anything that is
    neither clean UTF-8 with stray NULs nor clean UTF-16 is genuine binary data (kind "binary", no text) and can only be assessed by its provenance."""
    if not data:
        return KIND_EMPTY, ""
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        try:
            return KIND_TEXT_UTF16, data.decode("utf-16")
        except UnicodeDecodeError:
            return KIND_BINARY, None
    nul = data.count(0)
    ratio = nul / len(data)
    if 0.3 <= ratio <= 0.6 and len(data) % 2 == 0:
        for codec in ("utf-16-le", "utf-16-be"):
            try:
                text = data.decode(codec)
            except UnicodeDecodeError:
                continue
            if all(ch.isprintable() or ch in "\r\n\t" for ch in text):
                return KIND_TEXT_UTF16, text
    if nul <= max(STRAY_NUL_MIN_ALLOWANCE, STRAY_NUL_MAX_RATIO * len(data)):
        try:
            return KIND_TEXT_STRAY_NUL, data.replace(b"\x00", b"").decode("utf-8")
        except UnicodeDecodeError:
            return KIND_BINARY, None
    return KIND_BINARY, None


def _added_lines_of(patch: str):
    """Yield `(path, line_no, text)` for every line a unified `-U0` patch ADDS. Hunk-aware: inside a hunk every line is content, whatever it starts with (a
    content line that begins with "++" must not be mistaken for a file header and skipped)."""
    current, line_no, remaining = "", 0, 0
    for raw in patch.splitlines():
        if remaining > 0:
            if raw.startswith("\\"):
                continue
            remaining -= 1
            if raw.startswith("+"):
                line_no += 1
                yield current, line_no, raw[1:]
            continue
        if raw.startswith("+++ "):
            current = raw[6:] if raw.startswith("+++ b/") else raw[4:]
        elif raw.startswith("@@"):
            m = re.match(r"@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@", raw)
            if m:
                removed = int(m.group(1)) if m.group(1) is not None else 1
                added = int(m.group(3)) if m.group(3) is not None else 1
                line_no = int(m.group(2)) - 1
                remaining = removed + added


def scan_range(commit_range: str, deny: list[tuple[int, re.Pattern[str]]], applied: list[str] | None = None) -> tuple[list[str], list[str], int, list[str]]:
    """-> (findings, genuine-binary evidence to review, commits scanned, notes).

    Everything git presents as text is scanned exactly as before. Added to that (S9, DEC-222 scanner hardening): `git show` prints NO added lines for a file that
    git classifies as binary, which includes a text document that merely contains a NUL byte near its start. Every file version added or modified in a commit that
    git classifies as binary is therefore read and assessed (`assess_blob`):
      * text with stray NUL bytes or UTF-16 text  -> scanned in text mode like any other text (a note records that it was binary-classified text);
      * genuine binary data with a declared evidence suffix -> listed for the provenance review (unchanged);
      * genuine binary data with ANY OTHER suffix -> an `unassessable-binary-content` finding: its content cannot be assessed by this scan, so publication
        clearance is refused rather than the file silently skipped."""
    findings: list[str] = []
    binaries: list[str] = []
    notes: list[str] = []
    commits = git("rev-list", "--reverse", commit_range).split()
    for sha in commits:
        message = git("show", "-s", "--format=%B", sha)
        for rule, n in scan_text(message, deny).items():
            findings.append(f"{sha[:8]} <commit message> {rule} x{n}")
        names = git("-c", "core.quotepath=off", "diff-tree", "--no-commit-id", "--name-status", "-r", "--root", "--no-renames", sha).splitlines()
        added_or_modified = []
        for entry in names:
            status, _, name = entry.partition("\t")
            if status[:1] in "AM":
                added_or_modified.append((status, name))
                for rule, n in scan_text(name, deny).items():
                    findings.append(f"{sha[:8]} <file name {mask(name, deny)}> {rule} x{n}")
                if Path(name).suffix.lower() in BINARY_SUFFIXES:
                    binaries.append(f"{sha[:8]} {status} {mask(name, deny)}")
        for path, line_no, text in _added_lines_of(git("-c", "core.quotepath=off", "show", "--format=", "-U0", "--no-color", "--no-renames", sha)):
            for rule, n in scan_text(text, deny, generic=path != SELF_PATH).items():
                if allowance_applies(sha, path, line_no, text, rule, n):
                    if applied is not None:
                        applied.append(f"{sha[:8]} {mask(path, deny)}:{line_no} {rule} x{n}")
                    continue
                findings.append(f"{sha[:8]} {mask(path, deny)}:{line_no} {rule} x{n}")
        git_binary = {
            parts[2] for parts in (line.split("\t", 2) for line in git("-c", "core.quotepath=off", "diff-tree", "--no-commit-id", "--numstat", "-r", "--root", "--no-renames", sha).splitlines())
            if len(parts) == 3 and parts[0] == "-" and parts[1] == "-"
        }
        for status, name in added_or_modified:
            if name not in git_binary:
                continue
            kind, text = assess_blob(git_bytes("cat-file", "blob", f"{sha}:{name}"))
            declared = Path(name).suffix.lower() in BINARY_SUFFIXES
            if kind in (KIND_TEXT_STRAY_NUL, KIND_TEXT_UTF16):
                notes.append(f"{sha[:8]} {status} {mask(name, deny)} binary-classified text scanned in text mode ({kind})")
                if kind == KIND_TEXT_STRAY_NUL:
                    patch = git_bytes("-c", "core.quotepath=off", "show", "--text", "--format=", "-U0", "--no-color", "--no-renames", sha, "--", name).decode("utf-8", "replace")
                    lines = ((n, t.replace("\x00", "")) for _, n, t in _added_lines_of(patch))
                else:
                    lines = ((n + 1, t) for n, t in enumerate((text or "").splitlines()))          # whole version: the line diff of UTF-16 is not meaningful
                for n, t in lines:
                    for rule, count in scan_text(t, deny, generic=name != SELF_PATH).items():
                        findings.append(f"{sha[:8]} {mask(name, deny)}:{n} {rule} x{count}")
            elif kind == KIND_BINARY and not declared:
                findings.append(f"{sha[:8]} {mask(name, deny)} unassessable-binary-content x1")
            # KIND_BINARY with a declared evidence suffix: listed above for the provenance review; KIND_EMPTY: nothing to assess
    return findings, binaries, len(commits), notes


def self_test() -> int:
    deny = compile_denylist(["ZZ", "SYNTHETICSTEM"])
    cases = {
        "windows-user-profile-path": "see C:\\Users\\someone\\Desktop\\x",
        "drive-absolute-path": "D:\\Some Folder\\sub\\file",
        "email-address": "mail a.person@company.org now",
        "private-network-address": "host 10.1.2.3 here",
        "github-token": "token ghp_" + "a" * 36,
        "private-key-armor": "-----BEGIN RSA PRIVATE KEY-----",
        "credential-assignment": "password = hunter2hunter2",
        "deny-list-term-2": "uses synthetic" + "stem in a name",
        "deny-list-term-1": "the ZZ recorder",
    }
    failed = []
    for expected, text in cases.items():
        if expected not in scan_text(text, deny):
            failed.append(expected)
    clean = scan_text("Co-Authored-By: Claude <noreply@anthropic.com> and the word buzz and relative paths backend/tests/x.py", deny)
    if clean:
        failed.append(f"false positive: {sorted(clean)}")
    if failed:
        print("self-test FAILED:", failed)
        return 1
    print(f"self-test passed: {len(cases)} detection cases and one clean case")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--range", dest="commit_range")
    parser.add_argument("--denylist", action="append", default=[])
    parser.add_argument("--reference-config", action="append", default=[])
    parser.add_argument("--no-private", action="store_true")
    parser.add_argument("--baseline", help="revision whose tree is already public; private terms found there are reported separately, not as findings")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    if not args.commit_range:
        parser.error("--range is required (for example origin/main..HEAD)")
    env_list = os.environ.get("PUBLICATION_SCAN_DENYLIST")
    if env_list:
        args.denylist.append(env_list)
    if not (args.denylist or args.reference_config or args.no_private):
        print("no private deny-list supplied: pass --denylist / --reference-config (or PUBLICATION_SCAN_DENYLIST), or --no-private to scan generic rules only", file=sys.stderr)
        return 2
    try:
        terms = load_denylist(args.denylist, args.reference_config)
    except (OSError, ValueError) as exc:
        print(f"the private deny-list could not be read ({type(exc).__name__}); this is NOT a confidentiality check -- fix the location (exit 2)", file=sys.stderr)
        return 2
    if not terms and not args.no_private:
        print("the private deny-list supplied holds no terms; an empty list cannot support a confidentiality check (exit 2). Use --no-private only to scan the generic rules, knowingly", file=sys.stderr)
        return 2
    deny = compile_denylist(terms)
    allowed: list[str] = []
    findings, binaries, commits, notes = scan_range(args.commit_range, deny, allowed)
    already_public: Counter = Counter()
    if args.baseline and terms:
        public = {f"deny-list-term-{i + 1}" for i in terms_present_in_tree(terms, args.baseline)}
        kept = []
        for line in findings:
            rule = line.split()[2] if "<" not in line.split(None, 2)[1][:1] else line.split()[-2]
            tail = line.rsplit(" ", 2)
            rule = tail[-2]
            if rule in public:
                already_public[rule] += 1
            else:
                kept.append(line)
        findings = kept
    print(f"range {args.commit_range}: {commits} commits scanned; {len(terms)} private deny-list terms (not shown); generic rules {len(GENERIC_RULES)}")
    if args.baseline:
        print(f"already public in baseline {args.baseline} (not findings): {len(already_public)} distinct private terms, {sum(already_public.values())} occurrences in new lines")
    print(f"historical allowances applied (reviewed false positives, not findings): {len(allowed)}")
    for line in allowed:
        print("ALLOWED", line)
    for line in findings:
        print("FINDING", line)
    print(f"binary files added or modified (review their provenance and metadata): {len(binaries)}")
    for line in binaries:
        print("BINARY", line)
    print(f"binary-classified text scanned in text mode (git showed no lines for them): {len(notes)}")
    for line in notes:
        print("TEXT-IN-BINARY", line)
    unassessed = sum(1 for line in findings if " unassessable-binary-content x" in line)
    if unassessed:
        print(f"PUBLICATION CLEARANCE REFUSED: {unassessed} file version(s) are binary data under a suffix not declared as binary evidence; the scan cannot assess their content")
    if not terms:
        print("WARNING: generic rules only (--no-private): NO private deny-list was applied, so this is NOT a full confidentiality check")
    print(f"result: {'FINDINGS' if findings else 'no findings'} ({len(findings)})")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
