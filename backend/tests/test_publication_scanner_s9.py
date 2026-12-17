"""DEC-222 scanner hardening (Table S9-2, DEC-221 Amendment 36): relevant text must not escape the publication scanner because git classifies it as binary.

The defect: the scanner read each commit's added lines through `git show`, which prints NO lines for a file git classifies as binary -- including an ordinary text
document with one stray NUL byte near its start. Such a file was neither scanned nor listed. The correction assesses every git-binary-classified file version
(`assess_blob`): text is scanned in text mode and reported, declared binary evidence is listed for the provenance review as before, and anything else is an
`unassessable-binary-content` finding (clearance refused, exit 1).

Everything here is SYNTHETIC: throw-away git repositories under tmp_path, a made-up deny-list term, made-up paths. No real deny-list is read, and the tests assert
that the scanner never prints the term (DEC-222).
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "publication_confidentiality_scan.py"
TERM = "SYNTH-DENY-9X7Q-ALPHA"
OTHER = "SYNTH-DENY-4K2M-BETA"
# Synthetic strings that the scanner's own generic rules match, assembled at run time so that this file (which is committed) never contains them literally.
WIN_PROFILE_PATH = "C:" + "\\" + "Users" + "\\someone\\Desktop\\x"
CREDENTIAL_LINE = "pass" + "word = hunter2hunter2"
PNG = b"\x89PNG\r\n\x1a\n" + bytes(range(256)) * 4          # genuine binary data with a declared evidence suffix
BLOB = bytes(range(256)) * 8                                  # genuine binary data (not valid text)

ENV = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com",
       "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(["git", *args], cwd=repo, capture_output=True, env=ENV)
    assert result.returncode == 0, result.stderr.decode("utf-8", "replace")
    return result.stdout.decode("utf-8", "replace")


class Repo:
    def __init__(self, path: Path):
        self.path = path
        git(path, "init", "-q", "-b", "main")
        git(path, "config", "core.autocrlf", "false")
        (path / "README.md").write_text("synthetic repository\n", encoding="utf-8")
        git(path, "add", "-A")
        git(path, "commit", "-q", "-m", "base")
        self.base = git(path, "rev-parse", "HEAD").strip()

    def commit(self, message: str = "change", **files: bytes | str | None) -> str:
        for name, content in files.items():
            target = self.path / name.replace("__", "/")
            target.parent.mkdir(parents=True, exist_ok=True)
            if content is None:
                target.unlink()
            else:
                target.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
        git(self.path, "add", "-A")
        git(self.path, "commit", "-q", "-m", message)
        return git(self.path, "rev-parse", "HEAD").strip()

    def scan(self, *extra: str, denylist: Path | None = None, terms: tuple[str, ...] = (TERM,), range_: str | None = None):
        if denylist is None and terms:
            denylist = self.path.parent / "deny.txt"
            denylist.write_text("# synthetic\n" + "\n".join(terms) + "\n", encoding="utf-8")
        args = [sys.executable, str(SCRIPT), "--range", range_ or f"{self.base}..HEAD"]
        if denylist is not None:
            args += ["--denylist", str(denylist)]
        result = subprocess.run([*args, *extra], cwd=self.path, capture_output=True, env=ENV)
        out, err = result.stdout.decode("utf-8", "replace"), result.stderr.decode("utf-8", "replace")
        for forbidden in (TERM, OTHER):
            assert forbidden not in out and forbidden not in err, "the scanner printed a deny-list term"
        return result.returncode, out, err


@pytest.fixture
def repo(tmp_path):
    work = tmp_path / "work"
    work.mkdir()
    return Repo(work)


def findings(out: str) -> list[str]:
    return [line for line in out.splitlines() if line.startswith("FINDING")]


class TestOrdinaryTextIsUnchanged:
    def test_a_deny_list_match_in_plain_text_is_a_finding_and_the_term_is_never_printed(self, repo):
        repo.commit(doc=f"alpha\nthe {TERM} here\n", **{"notes.md": f"the {TERM} here\n"})
        code, out, _ = repo.scan()
        assert code == 1 and any("notes.md:1 deny-list-term-1" in line for line in findings(out))

    def test_clean_text_has_no_findings(self, repo):
        repo.commit(**{"notes.md": "nothing private here\n"})
        code, out, _ = repo.scan()
        assert code == 0 and "result: no findings (0)" in out

    def test_generic_rules_still_detect_local_paths_and_credentials(self, repo):
        repo.commit(**{"a.md": "see " + WIN_PROFILE_PATH + "\n", "b.md": CREDENTIAL_LINE + "\n"})
        code, out, _ = repo.scan()
        rules = " ".join(findings(out))
        assert code == 1 and "windows-user-profile-path" in rules and "credential-assignment" in rules

    def test_commit_messages_and_file_names_are_scanned(self, repo):
        repo.commit(f"mentions {TERM}", **{f"{TERM}.md": "x\n"})
        code, out, _ = repo.scan()
        assert code == 1 and any("<commit message>" in line for line in findings(out)) and any("<file name" in line for line in findings(out))

    def test_a_content_line_that_starts_like_a_diff_header_is_still_scanned(self, repo):
        repo.commit(**{"a.md": f"++ b/x {TERM}\n", "c.md": f"-- a/y {TERM}\n"})
        code, out, _ = repo.scan()
        assert code == 1 and len([line for line in findings(out) if "deny-list-term-1" in line]) == 2


class TestBinaryClassifiedText:
    TEXT_WITH_NUL = "line one\nline two\x00 stray\nline three\n"

    def test_git_itself_prints_no_lines_for_such_a_file_the_original_weakness(self, repo):
        repo.commit(**{"doc.md": self.TEXT_WITH_NUL + f"line four {TERM}\n"})
        shown = git(repo.path, "show", "--format=", "-U0", "HEAD")
        assert "Binary files" in shown and TERM not in shown                       # what the pre-S9 scanner was given

    def test_a_deny_list_match_in_text_with_a_stray_nul_is_found(self, repo):
        repo.commit(**{"doc.md": self.TEXT_WITH_NUL + f"line four {TERM}\n"})
        code, out, _ = repo.scan()
        assert code == 1
        assert any("doc.md:4 deny-list-term-1" in line for line in findings(out))
        assert any(line.startswith("TEXT-IN-BINARY") and "doc.md" in line and "text-with-stray-nul" in line for line in out.splitlines())

    def test_binary_classified_text_without_a_match_is_reported_visibly_but_is_not_a_finding(self, repo):
        repo.commit(**{"doc.md": self.TEXT_WITH_NUL})
        code, out, _ = repo.scan()
        assert code == 0 and "binary-classified text scanned in text mode (git showed no lines for them): 1" in out

    def test_a_generic_rule_match_in_such_text_is_found(self, repo):
        repo.commit(**{"doc.md": self.TEXT_WITH_NUL + "path " + WIN_PROFILE_PATH + "\n"})
        code, out, _ = repo.scan()
        assert code == 1 and any("windows-user-profile-path" in line for line in findings(out))

    def test_a_nul_inside_a_deny_list_term_does_not_hide_it(self, repo):
        repo.commit(**{"doc.md": "intro\n" + TERM[:6] + "\x00" + TERM[6:] + "\n"})
        code, out, _ = repo.scan()
        assert code == 1 and any("doc.md:2 deny-list-term-1" in line for line in findings(out))

    def test_relevant_added_content_in_a_historical_commit_is_found_even_though_it_is_gone_at_the_tip(self, repo):
        repo.commit("add", **{"doc.md": self.TEXT_WITH_NUL})
        middle = repo.commit("add the term", **{"doc.md": self.TEXT_WITH_NUL + f"leak {TERM}\n"})
        repo.commit("remove it again", **{"doc.md": self.TEXT_WITH_NUL})
        code, out, _ = repo.scan()
        assert code == 1 and any(line.startswith(f"FINDING {middle[:8]} doc.md:4") for line in out.splitlines())

    def test_only_added_lines_are_findings_an_unchanged_inherited_line_is_not_repeated(self, repo):
        repo.commit("add", **{"doc.md": self.TEXT_WITH_NUL + f"leak {TERM}\n"})
        later = repo.commit("unrelated edit", **{"doc.md": self.TEXT_WITH_NUL + f"leak {TERM}\nmore\n"})
        code, out, _ = repo.scan()
        assert not any(line.startswith(f"FINDING {later[:8]} doc.md:4") for line in out.splitlines())      # line 4 was not added by the second commit

    def test_utf16_text_is_decoded_and_scanned(self, repo):
        repo.commit(**{"doc.txt": ("header\n" + f"leak {TERM}\n").encode("utf-16")})
        code, out, _ = repo.scan()
        assert code == 1 and any("doc.txt:2 deny-list-term-1" in line for line in findings(out)) and "text-utf-16" in out

    def test_the_baseline_still_separates_inherited_terms_from_new_ones(self, repo):
        base = repo.commit("public term", **{"public.md": f"{TERM}\n"})
        repo.commit("new", **{"doc.md": self.TEXT_WITH_NUL + f"{TERM}\n"})
        code, out, _ = repo.scan("--baseline", base, range_=f"{base}..HEAD")
        assert code == 0 and "already public in baseline" in out and "1 distinct private terms" in out
        code, out, _ = repo.scan("--baseline", repo.base, range_=f"{base}..HEAD")
        assert code == 1


class TestGenuineBinaryEvidence:
    def test_declared_binary_evidence_is_listed_for_the_provenance_review_and_is_not_text_scanned(self, repo):
        repo.commit(**{"shot.png": PNG + TERM.encode()})
        code, out, _ = repo.scan()
        assert code == 0
        assert any(line.startswith("BINARY") and "shot.png" in line for line in out.splitlines())
        assert "binary-classified text scanned in text mode (git showed no lines for them): 0" in out and "unassessable" not in out

    def test_binary_data_under_an_undeclared_suffix_cannot_be_assessed_and_clearance_is_refused(self, repo):
        commit = repo.commit(**{"payload.bin": BLOB})
        code, out, _ = repo.scan()
        assert code == 1
        assert any(line.startswith(f"FINDING {commit[:8]} payload.bin unassessable-binary-content") for line in out.splitlines())
        assert "PUBLICATION CLEARANCE REFUSED" in out

    def test_a_declared_suffix_whose_content_is_really_text_is_scanned_not_trusted(self, repo):
        repo.commit(**{"shot.png": "plain text\x00 posing as evidence\n" + f"{TERM}\n"})
        code, out, _ = repo.scan()
        assert code == 1 and any("shot.png:2 deny-list-term-1" in line for line in findings(out))

    def test_an_empty_file_is_not_a_finding(self, repo):
        repo.commit(**{"empty.bin": b""})
        assert repo.scan()[0] == 0

    def test_a_text_file_without_nul_is_not_misreported_as_binary(self, repo):
        repo.commit(**{"plain.md": "ordinary\n"})
        _, out, _ = repo.scan()
        assert "scanned in text mode (git showed no lines for them): 0" in out


class TestFailClosedDenyListHandling:
    def test_a_missing_deny_list_is_a_refusal_not_a_clean_scan(self, repo, tmp_path):
        repo.commit(**{"notes.md": "x\n"})
        code, _, err = repo.scan(denylist=tmp_path / "missing.txt")
        assert code == 2 and "NOT a confidentiality check" in err

    def test_an_unreadable_deny_list_is_a_refusal(self, repo, tmp_path):
        repo.commit(**{"notes.md": "x\n"})
        directory = tmp_path / "a-directory"
        directory.mkdir()
        assert repo.scan(denylist=directory)[0] == 2

    def test_an_empty_deny_list_is_a_refusal(self, repo, tmp_path):
        repo.commit(**{"notes.md": "x\n"})
        empty = tmp_path / "empty.txt"
        empty.write_text("# only a comment\n\n", encoding="utf-8")
        code, _, err = repo.scan(denylist=empty)
        assert code == 2 and "empty list" in err

    def test_no_deny_list_at_all_is_a_refusal_unless_no_private_is_explicit_and_then_it_says_so(self, repo):
        repo.commit(**{"notes.md": WIN_PROFILE_PATH + "\n"})
        code, _, err = repo.scan(terms=())
        assert code == 2
        code, out, _ = repo.scan("--no-private", terms=())
        assert code == 1 and "NOT a full confidentiality check" in out and any("windows-user-profile-path" in line for line in findings(out))

    def test_the_refusals_hold_for_binary_classified_text_too(self, repo, tmp_path):
        repo.commit(**{"doc.md": f"a\x00b\n{TERM}\n"})
        assert repo.scan(denylist=tmp_path / "missing.txt")[0] == 2


class TestNoWeakening:
    def test_the_built_in_self_test_still_passes(self):
        result = subprocess.run([sys.executable, str(SCRIPT), "--self-test"], capture_output=True, text=True)
        assert result.returncode == 0 and "self-test passed" in result.stdout

    def test_every_generic_rule_is_still_registered(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("scanner_under_test", SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        assert set(module.GENERIC_RULES) == {"windows-user-profile-path", "unix-home-path", "drive-absolute-path", "cloud-storage-path", "email-address",
                                              "private-network-address", "github-token", "aws-access-key", "private-key-armor", "credential-assignment"}
        assert {".png", ".jpg", ".pdf", ".xlsx"} <= module.BINARY_SUFFIXES

    def test_assess_blob_classifies_each_kind(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("scanner_under_test2", SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        assert module.assess_blob(b"")[0] == module.KIND_EMPTY
        assert module.assess_blob(b"abc\x00def\n")[0] == module.KIND_TEXT_STRAY_NUL
        assert module.assess_blob("abc\n".encode("utf-16"))[0] == module.KIND_TEXT_UTF16
        assert module.assess_blob("abc\n".encode("utf-16-le"))[0] == module.KIND_TEXT_UTF16
        assert module.assess_blob(BLOB)[0] == module.KIND_BINARY and module.assess_blob(PNG)[0] == module.KIND_BINARY
        assert module.assess_blob(b"\xff\xfe\x00")[0] == module.KIND_BINARY            # a BOM without valid UTF-16 text
        assert module.assess_blob(b"\x00" * 64)[0] == module.KIND_BINARY               # almost all NUL is not text


class TestPrivateTermsNeverReachTheOutput:
    def test_a_term_that_is_part_of_a_path_is_masked_in_every_printed_line(self, repo):
        repo.commit(**{f"{TERM}__notes.md": f"the {TERM} here\n", f"{TERM}__doc.md": f"a\x00b\n{TERM}\n", f"{TERM}__shot.png": PNG, f"{TERM}__payload.bin": BLOB})
        code, out, err = repo.scan()                                  # Repo.scan asserts the term is absent from stdout and stderr
        assert code == 1 and "<deny-list-term-1>" in out and "notes.md:1 deny-list-term-1" in out
        assert any(line.startswith("BINARY") and "<deny-list-term-1>" in line for line in out.splitlines())
        assert any("unassessable-binary-content" in line and "<deny-list-term-1>" in line for line in findings(out))



# ---------------------------------------------------------------------------------------------------------------------------------------------------------
# Documented historical allowance (owner-approved 2026-12-17): ONE reviewed false positive is suppressed on an exact match, and nothing else is.
# Everything is synthetic; the real entry is checked structurally, never by matching real history.
# ---------------------------------------------------------------------------------------------------------------------------------------------------------
DRIVE_LINE = "see " + "D:" + "\\" + "Some Folder" + "\\" + "file"            # matches the generic drive-absolute-path rule; assembled at run time
SPEC = "browser-tests__sample.spec.js"


def load_scanner(name: str):
    import importlib.util
    spec = importlib.util.spec_from_file_location(name, SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TestHistoricalAllowance:
    def run_scan(self, repo, monkeypatch, entries, *, terms=(TERM,)):
        module = load_scanner("scanner_allowance_under_test")
        monkeypatch.chdir(repo.path)
        monkeypatch.setattr(module, "HISTORICAL_ALLOWANCES", tuple(entries))
        deny = module.compile_denylist(list(terms))
        applied: list[str] = []
        found, _, _, _ = module.scan_range(f"{repo.base}..HEAD", deny, applied)
        return found, applied

    def entry(self, sha, path="browser-tests/sample.spec.js", line=2, text=DRIVE_LINE, rule="drive-absolute-path", count=1):
        return (sha, path, line, text, rule, count)

    def test_the_exact_finding_is_suppressed_and_reported_as_applied(self, repo, monkeypatch):
        sha = repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha)])
        assert found == [] and len(applied) == 1 and "drive-absolute-path" in applied[0]

    def test_without_the_allowance_the_same_line_is_a_finding(self, repo, monkeypatch):
        repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [])
        assert len(found) == 1 and applied == []

    def test_the_same_text_in_another_commit_is_still_a_finding(self, repo, monkeypatch):
        allowed = repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n"})
        repo.commit(**{"browser-tests__other.spec.js": "first\n" + DRIVE_LINE + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(allowed)])
        assert len(applied) == 1 and len(found) == 1 and "other.spec.js" in found[0]

    def test_the_same_text_in_another_file_of_the_same_commit_is_still_a_finding(self, repo, monkeypatch):
        sha = repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n", "browser-tests__second.spec.js": "first\n" + DRIVE_LINE + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha)])
        assert len(applied) == 1 and len(found) == 1 and "second.spec.js" in found[0]

    def test_the_same_text_on_another_line_of_the_same_file_is_still_a_finding(self, repo, monkeypatch):
        sha = repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n" + DRIVE_LINE + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha)])
        assert len(applied) == 1 and len(found) == 1 and ":3 " in found[0]

    def test_different_text_on_the_allowed_path_and_line_is_still_a_finding(self, repo, monkeypatch):
        sha = repo.commit(**{SPEC: "first\n" + DRIVE_LINE + " and more\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha)])
        assert len(found) == 1 and applied == []

    def test_an_extra_occurrence_on_the_allowed_line_is_still_a_finding(self, repo, monkeypatch):
        doubled = DRIVE_LINE + " " + DRIVE_LINE
        sha = repo.commit(**{SPEC: "first\n" + doubled + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha, text=doubled, count=1)])
        assert len(found) == 1 and applied == []

    def test_another_rule_on_the_allowed_line_is_still_a_finding(self, repo, monkeypatch):
        line = DRIVE_LINE + " " + CREDENTIAL_LINE
        sha = repo.commit(**{SPEC: "first\n" + line + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha, text=line)])
        assert len(applied) == 1 and len(found) == 1 and "credential-assignment" in found[0]

    def test_a_private_deny_list_match_on_the_allowed_line_is_still_a_finding(self, repo, monkeypatch):
        line = DRIVE_LINE + " " + TERM
        sha = repo.commit(**{SPEC: "first\n" + line + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha, text=line)])
        assert len(applied) == 1 and len(found) == 1 and "deny-list-term-1" in found[0]

    def test_a_prefix_of_the_commit_sha_does_not_match(self, repo, monkeypatch):
        sha = repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n"})
        found, applied = self.run_scan(repo, monkeypatch, [self.entry(sha[:8])])
        assert len(found) == 1 and applied == []

    def test_the_cli_prints_the_applied_count(self, repo):
        repo.commit(**{SPEC: "first\n" + DRIVE_LINE + "\n"})
        code, out, _ = repo.scan()
        assert code == 1 and "historical allowances applied (reviewed false positives, not findings): 0" in out

    def test_the_real_table_has_exactly_the_one_reviewed_entry_and_it_still_describes_a_single_hit(self):
        module = load_scanner("scanner_real_table")
        assert len(module.HISTORICAL_ALLOWANCES) == 1
        sha, path, line, text, rule, count = module.HISTORICAL_ALLOWANCES[0]
        assert len(sha) == 40 and path == "browser-tests/d3-s3-waveform.spec.js" and line == 97 and rule == "drive-absolute-path" and count == 1
        assert dict(module.scan_text(text, [])) == {"drive-absolute-path": 1}          # the allowance still covers exactly what the scanner reports
        assert module.allowance_applies(sha, path, line, text, rule, 1)
        assert not module.allowance_applies(sha, path, line, text, rule, 2)
        assert not module.allowance_applies(sha, "browser-tests/d3-s3-closing.spec.js", line, text, rule, 1)
