"""Combine independent Coverlet runs before checking executable API changes."""

import argparse
from collections import defaultdict
import json
from pathlib import Path
import subprocess

from unit_quality import SOURCE, Line, changed_lines, metrics, only_report


# Integer percentages rounded down from the combined xUnit and HTTP baseline.
API_FLOORS = (99, 98)
MODULE_FLOORS = {
    "Billing": (100, 98),
    "Clinics": (99, 98),
    "Identity": (97, 97),
    "Infrastructure": (97, 97),
    "Messaging": (95, 93),
    "root": (99, 90),
}


def read_assembly(report):
    files = json.loads(report.read_text(encoding="utf-8"))["Odonto.Api.dll"]
    if not files:
        raise ValueError(f"Empty API coverage in {report.name}")
    return files


def merge_reports(paths):
    hits = {}
    branches = {}
    for path in paths:
        report_lines = 0
        for document, types in read_assembly(path).items():
            source = document.replace("\\", "/").split("/src/Odonto.Api/")[-1]
            if source.startswith("obj/"):
                # The OpenAPI source generator derives class names from the absolute source path.
                continue
            for class_name, methods in types.items():
                for method, data in methods.items():
                    for line, count in data["Lines"].items():
                        key = source, int(line)
                        hits[key] = hits.get(key, False) or count > 0
                        report_lines += count > 0
                    for branch in data["Branches"]:
                        key = (
                            source,
                            branch["Line"],
                            class_name,
                            method,
                            branch["Offset"],
                            branch["EndOffset"],
                            branch["Path"],
                            branch["Ordinal"],
                        )
                        branches[key] = branches.get(key, False) or branch["Hits"] > 0
        if report_lines == 0:
            raise ValueError(f"No executed API statements in {path.name}")
    files = defaultdict(dict)
    for (filename, number), hit in hits.items():
        files[filename][number] = Line(hit)
    for (filename, number, *_), hit in branches.items():
        line = files[filename].setdefault(number, Line())
        line.branches += 1
        line.covered_branches += hit
    return files


def print_metrics(label, lines):
    print(label)
    result = metrics(lines)
    for metric, count, total in result:
        if total:
            print(f"  {metric}: {count}/{total} ({count / total:.1%})")
    return result


def check_floors(label, results, floors):
    return [
        f"{label} {metric}: {count}/{total}, minimum {floor}%"
        for (metric, count, total), floor in zip(results, floors, strict=True)
        if not total or count * 100 < total * floor
    ]


def check_total(files):
    label = "xUnit + HTTP API"
    results = print_metrics(
        label, (line for lines in files.values() for line in lines.values())
    )
    return check_floors(label, results, API_FLOORS)


def check_diff(files, changed):
    failures = []
    for filename, changes in changed.items():
        if not changes:
            continue
        if filename not in files:
            failures.append(f"Missing API coverage for {filename}")
            continue
        lines = [
            files[filename][number] for number in changes if number in files[filename]
        ]
        results = print_metrics(filename, lines)
        # Failure in a critical branch should require a test on the decision, not just the line.
        branch_floor = (
            90 if filename.startswith(("Identity/", "Clinics/", "Billing/")) else 80
        )
        for (metric, count, total), floor in zip(
            results, (85, branch_floor), strict=True
        ):
            if total and count * 100 < total * floor:
                failures.append(
                    f"{filename} {metric}: {count}/{total}, minimum {floor}%"
                )
    return failures


def check_modules(files):
    modules = defaultdict(list)
    for path, lines in files.items():
        module = path.split("/", 1)[0] if "/" in path else "root"
        modules[module].extend(lines.values())
    failures = []
    for module, floors in MODULE_FLOORS.items():
        if not modules[module]:
            failures.append(f"Missing evidence for API module {module}")
            continue
        failures.extend(
            check_floors(module, print_metrics(module, modules[module]), floors)
        )
    return failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("unit_folder", type=Path)
    parser.add_argument("http_report", type=Path)
    parser.add_argument("--additional-report", type=Path, action="append", default=[])
    parser.add_argument("--base", default="")
    options = parser.parse_args()
    try:
        reports = (
            only_report(options.unit_folder, "*/coverage.json"),
            options.http_report,
            *options.additional_report,
        )
        files = merge_reports(reports)
        failures = check_total(files)
        failures.extend(check_modules(files))
        if options.base:
            arguments = [
                "git",
                "diff",
                "--no-ext-diff",
                "--no-renames",
                "--unified=0",
                options.base,
                "HEAD",
                "--",
                SOURCE,
            ]
            paths = subprocess.check_output(
                ["git", "ls-files", "-z", "--", SOURCE],
                encoding="utf-8",
            )
            tracked = {
                path.removeprefix(SOURCE)
                for path in paths.split("\0")
                if path.endswith(".cs")
            }
            diff = subprocess.check_output(arguments, encoding="utf-8")
            failures.extend(check_diff(files, changed_lines(diff, tracked)))
        if failures:
            parser.exit(
                1, "API coverage below requirements:\n" + "\n".join(failures) + "\n"
            )
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"API coverage evidence failed: {error}\n")


if __name__ == "__main__":
    main()
