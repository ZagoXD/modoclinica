import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from api_coverage import check_diff, check_total, merge_reports
from unit_quality import Line


def document(path, chosen_branch):
    return {
        "Odonto.Api.dll": {
            path: {
                "Odonto.Api.Clinics.Sample": {
                    "Select": {
                        "Lines": {"7": 1, "12": 0},
                        "Branches": [
                            {
                                "Line": 7,
                                "Offset": 0,
                                "EndOffset": 2,
                                "Path": index,
                                "Ordinal": index,
                                "Hits": int(chosen_branch == index),
                            }
                            for index in (0, 1)
                        ],
                    }
                }
            }
        }
    }


class APIQualityTests(unittest.TestCase):
    def test_combined_gate_applies_exact_threshold_before_rounding(self):
        files = {
            "Clinics/A.cs": {1: Line(hit=True, covered_branches=980, branches=1000)},
            "Identity/B.cs": {1: Line(hit=True, covered_branches=979, branches=1000)},
        }
        self.assertEqual(
            check_total(files),
            ["xUnit + HTTP API ramificações: 1959/2000, minimum 98%"],
        )
        files["Identity/B.cs"][1].covered_branches = 980
        self.assertEqual(check_total(files), [])

    def test_combined_gate_requires_evidence_of_lines_and_branches(self):
        self.assertEqual(len(check_total({})), 2)
        files = {"Clinics/A.cs": {1: Line(hit=True)}}
        self.assertEqual(
            check_total(files), ["xUnit + HTTP API ramificações: 0/0, minimum 98%"]
        )

    def test_merges_hits_on_branch_identity_across_runner_paths(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            unit, http = (root / f"{name}.json" for name in ("unit", "http"))
            for index, path in enumerate((unit, http)):
                prefix = "/home/runner/backend-dotnet" if index == 0 else "/src"
                path.write_text(
                    json.dumps(
                        document(prefix + "/src/Odonto.Api/Clinics/Sample.cs", index)
                    ),
                    encoding="utf-8",
                )
            files = merge_reports((unit, http))
            self.assertEqual(len(files), 1)
            line = files["Clinics/Sample.cs"][7]
            self.assertEqual(
                (line.hit, line.covered_branches, line.branches), (True, 2, 2)
            )
            self.assertEqual(check_diff(files, {"Clinics/Sample.cs": {7}}), [])
            self.assertTrue(check_diff(files, {"Clinics/Sample.cs": {12}}))
            self.assertTrue(check_diff(files, {"Clinics/Absent.cs": {7}}))

    def test_rejects_missing_runtime_report(self):
        with TemporaryDirectory() as folder:
            with self.assertRaises(FileNotFoundError):
                merge_reports([Path(folder) / "http.json"])


if __name__ == "__main__":
    unittest.main()
