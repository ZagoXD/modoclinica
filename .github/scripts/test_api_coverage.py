import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from api_coverage import check_diff, merge_reports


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
