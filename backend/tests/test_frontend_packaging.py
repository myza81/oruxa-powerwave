"""Frontend image packaging (2G): every local asset the application loads must be copied into the nginx image.

`frontend/Dockerfile` has no per-file inventory for the Calculated Channels scripts and stylesheets: a wildcard rule copies them. This test
reads the Dockerfile's COPY rules, expands them against the build context the way Docker does (wildcards, directories), applies
`.dockerignore`, and proves that every local script, stylesheet and registry icon that index.html references would exist in the image at the
same relative path. A real image build also needs a container runtime, which CI/the owner machine provides (see the closure record).
"""

from __future__ import annotations

import fnmatch
import glob
import json
import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
INDEX = (FRONTEND / "index.html").read_text(encoding="utf-8")
DOCKERFILE = (FRONTEND / "Dockerfile").read_text(encoding="utf-8")


def copy_rules() -> list[tuple[list[str], str]]:
    rules = []
    for line in DOCKERFILE.splitlines():
        match = re.match(r"\s*COPY\s+(?!--)(.+?)\s+(/\S+)\s*$", line)
        if match:
            rules.append((match.group(1).split(), match.group(2)))
    return rules


def ignored(relative: str) -> bool:
    for line in (FRONTEND / ".dockerignore").read_text(encoding="utf-8").splitlines():
        pattern = line.strip()
        if not pattern or pattern.startswith("#") or pattern.startswith("!"):
            continue
        if pattern.startswith("**/"):
            if fnmatch.fnmatch(relative, pattern[3:]) or fnmatch.fnmatch(relative.rsplit("/", 1)[-1], pattern[3:]) or fnmatch.fnmatch(relative, pattern):
                return True
        elif fnmatch.fnmatch(relative, pattern) or relative.startswith(pattern.rstrip("/") + "/"):
            return True
    return False


def image_files() -> set[str]:
    """Relative paths (under /usr/share/nginx/html) the image would contain from the COPY rules."""
    present: set[str] = set()
    for sources, destination in copy_rules():
        base = destination.removeprefix("/usr/share/nginx/html").strip("/")
        for source in sources:
            for match in glob.glob(str(FRONTEND / source)):
                path = Path(match)
                relative = path.relative_to(FRONTEND).as_posix()
                files = [p for p in path.rglob("*") if p.is_file()] if path.is_dir() else [path]
                for file in files:
                    rel = file.relative_to(FRONTEND).as_posix()
                    if ignored(rel):
                        continue
                    if path.is_dir():
                        # Docker copies the directory's CONTENTS into the destination
                        target = (base + "/" if base else "") + file.relative_to(path).as_posix()
                    elif destination.endswith("/"):
                        target = (base + "/" if base else "") + file.name
                    else:
                        target = base
                    present.add(target.strip("/"))
    return present


def referenced_local_assets() -> set[str]:
    refs = set(re.findall(r'<script[^>]*\bsrc="([^"]+)"', INDEX)) | set(re.findall(r'<link[^>]*\bhref="([^"]+)"', INDEX))
    return {r for r in refs if not re.match(r"(?:[a-z]+:)?//|data:|#", r)}


def test_every_script_and_stylesheet_index_html_loads_is_in_the_image():
    present = image_files()
    missing = sorted(asset for asset in referenced_local_assets() if asset not in present)
    assert missing == [], f"index.html references assets the image would not contain: {missing}"


def test_every_calculated_channels_frontend_file_is_in_the_image():
    present = image_files()
    files = sorted(p.name for p in FRONTEND.glob("calculated-channels-*") if p.suffix in (".js", ".css"))
    assert len(files) >= 30
    assert [f for f in files if f not in present] == []


def test_every_registry_icon_path_resolves_and_ships():
    present = image_files()
    registry = INDEX[INDEX.index("const WW_TOOL_ICONS"):]
    paths = set(re.findall(r'"(assets/icons/[^"]+\.svg)"', registry[: registry.index("};")]))
    assert paths, "expected asset-backed icon keys"
    assert sorted(p for p in paths if not (FRONTEND / p).is_file()) == []
    assert sorted(p for p in paths if p not in present) == []
    manifest = json.loads((FRONTEND / "assets" / "icons" / "manifest.json").read_text(encoding="utf-8"))
    assert all(entry["file"] is None or f"assets/icons/{entry['file']}" in present for entry in manifest.values())


def test_the_wildcard_rule_is_the_mechanism_not_a_manual_inventory():
    assert "COPY calculated-channels-*.js calculated-channels-*.css /usr/share/nginx/html/" in DOCKERFILE
    assert len(re.findall(r"calculated-channels-editor", DOCKERFILE)) == 0
