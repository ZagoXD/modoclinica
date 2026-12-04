from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from unit_quality import (
    FLOORS,
    SOURCE,
    Line,
    changed_lines,
    check_coverage,
    only_report,
    verify_trx,
)


class UnitQualityTests(unittest.TestCase):
    def setUp(self):
        self.coverage = {filename: {5: Line(True, 2, 2)} for filename in FLOORS}

    def test_reads_added_lines_and_zero_length_deletions(self):
        filename = "Identity/Actor.cs"
        path = SOURCE + filename
        diff = f"""diff --git a/{path} b/{path}
--- a/{path}
+++ b/{path}
@@ -4,0 +5,2 @@
+one
+two
@@ -10,1 +12,0 @@
-old
diff --git a/README.md b/README.md
--- a/README.md
+++ b/README.md
@@ -2 +2 @@
-before
+after
"""
        self.assertEqual(changed_lines(diff), {filename: {5, 6}})

    def test_accepts_executable_lines_that_meet_the_diff_thresholds(self):
        self.assertEqual(
            check_coverage(
                self.coverage, {"Identity/Actor.cs": {5, 6}}, emit=lambda _: None
            ),
            [],
        )

    def test_enforces_diff_even_when_module_meets_its_floor(self):
        filename = "Identity/Actor.cs"
        self.coverage[filename][5] = Line(True, 20, 20)
        self.coverage[filename][6] = Line(True, 1, 2)
        failures = check_coverage(self.coverage, {filename: {6}}, emit=lambda _: None)
        self.assertEqual(len(failures), 1)
        self.assertIn("(diff)", failures[0])

    def test_detects_existing_module_regression_without_diff(self):
        self.coverage["Clinics/PatientRules.cs"][5] = Line(False, 0, 2)
        self.assertEqual(len(check_coverage(self.coverage, {}, emit=lambda _: None)), 2)

    def test_rejects_missing_or_skipped_results(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            with self.assertRaises(ValueError):
                only_report(root, "*.trx")
            trx = root / "all.trx"
            for total, passed in ((0, 0), (2, 1), (2, 2)):
                trx.write_text(
                    '<TestRun xmlns="urn:test"><ResultSummary>'
                    f'<Counters total="{total}" passed="{passed}"/>'
                    "</ResultSummary></TestRun>",
                    encoding="utf-8",
                )
                if total == 2 and passed == 2:
                    self.assertEqual(verify_trx(only_report(root, "*.trx")), 2)
                else:
                    with self.assertRaises(ValueError):
                        verify_trx(trx)


if __name__ == "__main__":
    unittest.main()
