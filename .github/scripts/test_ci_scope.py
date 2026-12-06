import unittest

from ci_scope import SUITES, changed_paths, select


class ScopeTests(unittest.TestCase):
    def test_frontend_change_and_documentation_do_not_run_backend_tests(self):
        self.assertEqual(
            select(["frontend/src/app/file.tsx", "docs/case.md"]), {"frontend"}
        )

    def test_api_changes_select_their_own_tests(self):
        self.assertEqual(
            select(["backend-dotnet/src/Example.cs", "compose.yaml"]), {"dotnet"}
        )

    def test_combined_changes_select_each_affected_suite(self):
        self.assertEqual(
            select(["frontend/package-lock.json", "backend-dotnet/global.json"]),
            {"frontend", "dotnet"},
        )
        self.assertEqual(select([".env.example"]), SUITES)

    def test_documentation_only_can_skip_all_suites(self):
        self.assertEqual(select(["README.md", "docs/backlog.md"]), set())

    def test_openapi_inventory_is_a_backend_test_input(self):
        self.assertEqual(
            select(["docs/1.0/inventario-testes-modoclinica.md"]), {"dotnet"}
        )
        self.assertEqual(select(["docs/2.0/contrato-http.md"]), {"dotnet"})

    def test_openapi_snapshot_requires_published_backend_and_frontend_types(self):
        self.assertEqual(select(["frontend/src/shared/api/openapi.json"]), SUITES)

    def test_unknown_paths_and_workflow_changes_run_all_suites(self):
        for path in (".github/workflows/ci.yml", "tests/unknown.py", ".gitattributes"):
            with self.subTest(path=path):
                self.assertEqual(select([path]), SUITES)

    def test_missing_baseline_is_detected(self):
        self.assertIsNone(changed_paths(""))
        self.assertIsNone(changed_paths("0000000000000000000000000000000000000000"))


if __name__ == "__main__":
    unittest.main()
