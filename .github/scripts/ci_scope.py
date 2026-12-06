"""Select CI checks from the paths changed in the revision under test."""

import os
import subprocess
from pathlib import Path

SUITES = frozenset({"frontend", "dotnet"})


def select(paths):
    suites = set()
    for path in paths:
        if path == "frontend/src/shared/api/openapi.json":
            return SUITES
        if path in {
            "docs/1.0/inventario-testes-modoclinica.md",
            "docs/2.0/contrato-http.md",
        }:
            suites.add("dotnet")
            continue
        if path == "README.md" or path.startswith("docs/"):
            continue
        if path.startswith("frontend/"):
            suites.add("frontend")
        elif path.startswith("backend-dotnet/") or path == "compose.yaml":
            suites.add("dotnet")
        else:
            return SUITES
    return suites


def changed_paths(base):
    if not base:
        return None
    revision = subprocess.run(
        [
            "git",
            "rev-parse",
            "--verify",
            "--quiet",
            "--end-of-options",
            f"{base}^{{commit}}",
        ],
        capture_output=True,
        text=True,
    )
    if revision.returncode:
        return None

    raw = subprocess.check_output(
        [
            "git",
            "diff",
            "--no-renames",
            "--name-only",
            "-z",
            revision.stdout.strip(),
            "HEAD",
            "--",
        ]
    )
    return [os.fsdecode(path) for path in raw.split(b"\0") if path]


if __name__ == "__main__":
    base = os.environ.get("BASE_SHA", "")
    paths = changed_paths(base)
    suites = SUITES if paths is None else select(paths)
    print("Selected checks:", ", ".join(sorted(suites)) or "documentation only")
    if paths is None:
        print("No baseline is available. Running all suites.")
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf-8") as output:
        for suite in sorted(SUITES):
            print(f"{suite}={str(suite in suites).lower()}", file=output)
        print(f"base={base if paths is not None else ''}", file=output)
