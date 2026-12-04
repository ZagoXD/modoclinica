"""Require xUnit evidence and enforce the baseline and diff on core C# rules."""

import argparse
from dataclasses import dataclass
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET


SOURCE = "backend-dotnet/src/Odonto.Api/"
# Initial floors from xUnit. Endpoint code requires combined HTTP coverage.
FLOORS = {
    "Billing/BillingRules.cs": (100, 95),
    "Clinics/PatientRules.cs": (100, 100),
    "Identity/Actor.cs": (100, 95),
    "Identity/Authenticator.cs": (100, 100),
}


@dataclass
class Line:
    hit: bool = False
    covered_branches: int = 0
    branches: int = 0


def read_coverage(path):
    files = {}
    for cls in ET.parse(path).findall("./packages/package/classes/class"):
        filename = cls.attrib["filename"].replace("\\", "/")
        for tracked in FLOORS:
            if filename != tracked and not filename.endswith("/" + tracked):
                continue
            lines = files.setdefault(tracked, {})
            for node in cls.findall("./lines/line"):
                line = lines.setdefault(int(node.attrib["number"]), Line())
                line.hit |= int(node.attrib["hits"]) > 0
                if node.get("branch", "").lower() == "true":
                    counts = re.fullmatch(
                        r"\s*\d+(?:\.\d+)?%\s*\((\d+)/(\d+)\)",
                        node.attrib["condition-coverage"],
                    )
                    if counts is None:
                        raise ValueError(f"Invalid branch evidence for {tracked}")
                    covered, total = map(int, counts.groups())
                    if not 0 <= covered <= total or total == 0:
                        raise ValueError(f"Invalid branch counts for {tracked}")
                    line.covered_branches += covered
                    line.branches += total
    for filename in FLOORS.keys() - files.keys():
        raise ValueError(f"Missing coverage for {filename}")
    return files


def changed_lines(diff, tracked=None):
    tracked = FLOORS if tracked is None else tracked
    files = {}
    filename = None
    for line in diff.splitlines():
        if line.startswith("diff --git "):
            filename = None
        elif line.startswith("+++ b/" + SOURCE):
            filename = line.removeprefix("+++ b/" + SOURCE).rstrip("\t")
        elif filename in tracked:
            match = re.match(r"^@@ .* \+(\d+)(?:,(\d+))? @@", line)
            if match:
                start = int(match[1])
                count = 1 if match[2] is None else int(match[2])
                files.setdefault(filename, set()).update(range(start, start + count))
    return files


def metrics(lines):
    lines = list(lines)
    return [
        ("linhas", sum(line.hit for line in lines), len(lines)),
        (
            "ramificações",
            sum(line.covered_branches for line in lines),
            sum(line.branches for line in lines),
        ),
    ]


def check_coverage(files, changed, emit=print):
    failures = []
    for filename, floors in FLOORS.items():
        lines = files[filename]
        if not lines:
            failures.append(f"Missing executable line evidence for {filename}")
            continue
        diff_lines = [
            lines[number] for number in changed.get(filename, ()) if number in lines
        ]
        checks = [
            ("total", metrics(lines.values()), floors),
            ("diff", metrics(diff_lines), (85, 90)),
        ]
        for scope, counts, thresholds in checks:
            for (metric, covered, total), minimum in zip(
                counts, thresholds, strict=True
            ):
                if not total:
                    continue
                result = f"{filename} ({scope}) {metric}: {covered}/{total} (mínimo {minimum}%)"
                emit(result)
                if covered * 100 < total * minimum:
                    failures.append(result)
    return failures


def verify_trx(path):
    root = ET.parse(path)
    counters = root.find("./{*}ResultSummary/{*}Counters")
    if counters is None:
        raise ValueError("Missing xUnit counters")
    total = int(counters.attrib["total"])
    if total <= 0 or int(counters.attrib["passed"]) != total:
        raise ValueError(
            "The required xUnit suite must have passing results for all cases"
        )
    return total


def only_report(results, pattern):
    paths = sorted(results.glob(pattern))
    if len(paths) != 1:
        raise ValueError(
            f"Expected one {pattern} report in {results}, found {len(paths)}"
        )
    return paths[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("--base", default="")
    options = parser.parse_args()
    results = options.results
    try:
        coverage = read_coverage(only_report(results, "*/coverage.cobertura.xml"))
        print(f"xUnit: {verify_trx(only_report(results, '*.trx'))} casos aprovados")
        diff = (
            subprocess.check_output(
                [
                    "git",
                    "diff",
                    "--no-ext-diff",
                    "--no-renames",
                    "--unified=0",
                    options.base,
                    "HEAD",
                    "--",
                    SOURCE,
                ],
                encoding="utf-8",
            )
            if options.base
            else ""
        )
        failures = check_coverage(coverage, changed_lines(diff))
    except (
        OSError,
        ValueError,
        KeyError,
        ET.ParseError,
        subprocess.CalledProcessError,
    ) as error:
        parser.exit(1, f"Evidence validation failed: {error}\n")
    if failures:
        parser.exit(
            1, "Regression in required coverage:\n" + "\n".join(failures) + "\n"
        )


if __name__ == "__main__":
    main()
