"""Exercise upgrades and rollback using an auxiliary database in the test stack."""

from contextlib import contextmanager
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
import unittest
from uuid import uuid4

from stack_sql import compose_command, db_tool, docker, postgres


MIGRATIONS = Path(__file__).resolve().parents[1] / "src/Odonto.Api/Migrations"
PILOT_CLINIC = "30000000-0000-4000-8000-000000000002"


@contextmanager
def start_api(database, *, environment="Development", seed_demo=False):
    name = f"{compose_command()[-1]}-migration-{uuid4().hex[:8]}"
    try:
        docker(
            *compose_command(),
            "run",
            "--detach",
            "--no-deps",
            "--name",
            name,
            "-e",
            f"ASPNETCORE_ENVIRONMENT={environment}",
            "-e",
            f"Database__SeedDemo={str(seed_demo).lower()}",
            "-e",
            "ConnectionStrings__Odonto=Host=postgres;Database="
            + database
            + ";Username=odonto_local;Password=odonto_local",
            "api",
        )
        yield name
    finally:
        docker("rm", "--force", name, check=False)


def wait_for_start_or_exit(container):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        logs = docker("logs", container)
        output = logs.stdout + logs.stderr
        if "Application started." in output:
            return True, output
        if (
            docker("inspect", "--format", "{{.State.Status}}", container).stdout.strip()
            == "exited"
        ):
            logs = docker("logs", container)
            return False, logs.stdout + logs.stderr
        time.sleep(0.15)
    raise AssertionError(output)


def applied(database):
    return postgres(
        "SELECT name || '|' || applied_at FROM odonto.schema_migrations ORDER BY name;",
        database,
    ).splitlines()


class OperationContract(unittest.TestCase):
    def test_V2_45_upgrade_preserves_only_the_two_existing_assisted_sites(self):
        database = f"modo_site_{uuid4().hex[:12]}"
        db_tool("createdb", "-U", "odonto_local", database)
        try:
            files = sorted(MIGRATIONS.glob("*.sql"))
            prior = [path for path in files if path.name < "0039-site-checkout.sql"]
            migrations = [
                path.read_text(encoding="utf-8-sig")
                + f"\nINSERT INTO odonto.schema_migrations(name) VALUES ('Odonto.Api.Migrations.{path.name}');"
                for path in prior
            ]
            postgres(
                "CREATE SCHEMA odonto; CREATE TABLE odonto.schema_migrations "
                "(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());\n"
                + "\n".join(migrations),
                database,
            )
            clinics = [
                (uuid4(), host)
                for host in (
                    "clinica-piloto.modoclinica.com",
                    "clinica.pokenathso.com.br",
                    "outra-clinica.example.test",
                )
            ]
            for clinic, host in clinics:
                postgres(
                    f"""
                    INSERT INTO odonto.clinics(id,slug,name) VALUES ('{clinic}','site-{clinic}','Clínica teste');
                    INSERT INTO odonto.subscriptions(clinic_id,plan) VALUES ('{clinic}','solo');
                    INSERT INTO odonto.clinic_sites(clinic_id,hostname,verified_at,published_at,published)
                    VALUES ('{clinic}','{host}',now(),now(),'{{"name":"publicação anterior"}}');
                    """,
                    database,
                )
            with start_api(database) as upgraded:
                ready, logs = wait_for_start_or_exit(upgraded)
                self.assertTrue(ready, logs)
            self.assertEqual(
                postgres(
                    "SELECT legacy_entitled_hostname FROM odonto.clinic_sites WHERE legacy_entitled_hostname IS NOT NULL ORDER BY 1;",
                    database,
                ).splitlines(),
                ["clinica-piloto.modoclinica.com", "clinica.pokenathso.com.br"],
            )
            self.assertEqual(
                postgres(
                    "SELECT count(*) FROM odonto.clinic_sites WHERE published->>'name'='publicação anterior';",
                    database,
                ),
                "3",
            )
            self.assertEqual(
                postgres(
                    "SELECT count(*) FROM odonto.subscriptions WHERE test_site_paid_until IS NOT NULL;",
                    database,
                ),
                "0",
            )
        finally:
            db_tool("dropdb", "--force", "-U", "odonto_local", database)

    def test_OP_07_synthetic_bootstrap_authenticates_distinct_roles_and_refuses_nonempty_prod(
        self,
    ):
        root = Path(__file__).resolve().parents[2]
        with TemporaryDirectory() as temporary:
            prepared = Path(temporary)
            for environment in ("dev", "prod"):
                subprocess.run(
                    [
                        sys.executable,
                        str(root / "infra/aws/prepare-demo.py"),
                        environment,
                        str(prepared / environment),
                    ],
                    check=True,
                    capture_output=True,
                    timeout=8,
                )
            prod = (prepared / "prod/fixture.sql").read_text(encoding="utf-8")
            rejected = db_tool(
                "psql",
                "-XqAt",
                "-U",
                "odonto_local",
                "-d",
                "odonto_v1",
                content=prod,
                check=False,
            )
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn("requires an empty application database", rejected.stderr)
            self.assertEqual(
                postgres(
                    "SELECT count(*) FROM odonto.clinics WHERE slug='modo20-demo-prod';"
                ),
                "0",
            )
            empty_database = f"modo_demo_{uuid4().hex[:12]}"
            db_tool("createdb", "-U", "odonto_local", empty_database)
            try:
                with start_api(empty_database) as container:
                    started, _ = wait_for_start_or_exit(container)
                    self.assertTrue(started)
                postgres(prod, empty_database)
                self.assertEqual(
                    postgres("SELECT slug FROM odonto.clinics;", empty_database),
                    "modo20-demo-prod",
                )
                self.assertEqual(
                    postgres("SELECT count(*) FROM odonto.users;", empty_database), "4"
                )
            finally:
                db_tool("dropdb", "--force", "-U", "odonto_local", empty_database)
            dev = (prepared / "dev/fixture.sql").read_text(encoding="utf-8")
            postgres(dev)
            accounts = json.loads(
                (prepared / "dev/access.json").read_text(encoding="utf-8")
            )

        clinic_id = accounts["clinicId"]
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.users WHERE clinic_id='{clinic_id}';"
            ),
            "3",
        )
        self.assertEqual(
            postgres(
                f"SELECT count(*) FROM odonto.patients WHERE clinic_id='{clinic_id}' AND phone IS NULL AND NOT whatsapp;"
            ),
            "1",
        )
        for role, user in accounts["accounts"].items():
            payload = db_tool(
                "wget",
                "-T",
                "5",
                "-S",
                "-O",
                "-",
                "--header",
                "X-Odonto-Request: 1",
                "--header",
                "Content-Type: application/json",
                "--post-data",
                json.dumps(user),
                "http://api:8080/api/v1/auth/login",
                check=False,
            )
            code = 202 if role in {"operator", "admin"} else 204
            self.assertIn(f"HTTP/1.1 {code}", payload.stderr)

    def test_OP_01_production_demo_seed_fails_before_changing_the_schema(self):
        database = f"modo_invalid_seed_{uuid4().hex[:12]}"
        db_tool("createdb", "-U", "odonto_local", database)
        try:
            with start_api(
                database, environment="Production", seed_demo=True
            ) as container:
                started, logs = wait_for_start_or_exit(container)
                self.assertFalse(started, logs)
                self.assertIn("Demo data requires the Development environment.", logs)
            self.assertEqual(
                postgres("SELECT to_regnamespace('odonto') IS NULL;", database), "t"
            )
        finally:
            db_tool("dropdb", "--force", "-U", "odonto_local", database)

    def test_OP_01_fresh_schema_matches_ordered_migration_inventory(self):
        expected = [
            f"Odonto.Api.Migrations.{path.name}"
            for path in sorted(MIGRATIONS.glob("*.sql"))
        ]
        actual = [entry.split("|", 1)[0] for entry in applied("odonto_v1")]
        self.assertEqual(actual, expected)

    def test_OP_01_rolls_back_partial_upgrade_and_reapplies_once(self):
        database = f"modo_upgrade_{uuid4().hex[:12]}"
        db_tool("createdb", "-U", "odonto_local", database)
        try:
            self.check_upgrade(database)
        finally:
            db_tool("dropdb", "--force", "-U", "odonto_local", database)

    def check_upgrade(self, database):
        postgres(
            """
            CREATE SCHEMA odonto;
            CREATE TABLE odonto.schema_migrations (
                name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
            );
            """,
            database,
        )
        previous_files = sorted(MIGRATIONS.glob("*.sql"))[:7]
        for path in previous_files:
            postgres(
                "BEGIN;\n"
                + path.read_text(encoding="utf-8-sig")
                + f"""
                INSERT INTO odonto.schema_migrations(name)
                VALUES ('Odonto.Api.Migrations.{path.name}');
                COMMIT;
                """,
                database,
            )
        before = applied(database)
        self.assertEqual(len(before), 7)
        postgres(
            f"""
            INSERT INTO odonto.clinics(id,slug,name)
                VALUES ('{PILOT_CLINIC}','upgrade-qa','Snapshot QA');
            INSERT INTO odonto.subscriptions(clinic_id,plan) VALUES ('{PILOT_CLINIC}','solo');
            CREATE TABLE odonto.dentists (blocked boolean);
            """,
            database,
        )
        with start_api(database) as interrupted:
            ready, logs = wait_for_start_or_exit(interrupted)
            self.assertFalse(ready, logs)
            self.assertIn("42P07", logs)

        self.assertEqual(applied(database), before)
        self.assertEqual(
            postgres("SELECT to_regclass('odonto.specialties') IS NULL;", database), "t"
        )
        postgres("DROP TABLE odonto.dentists;", database)

        with start_api(database) as resumed:
            ready, logs = wait_for_start_or_exit(resumed)
            self.assertTrue(ready, logs)
        upgraded = applied(database)
        self.assertEqual(upgraded[:7], before)
        self.assertEqual(len(upgraded), len(list(MIGRATIONS.glob("*.sql"))))
        self.assertEqual(
            postgres(
                f"SELECT plan FROM odonto.subscriptions WHERE clinic_id='{PILOT_CLINIC}';",
                database,
            ),
            "solo",
        )
        with start_api(database) as repeated:
            ready, logs = wait_for_start_or_exit(repeated)
            self.assertTrue(ready, logs)
        self.assertEqual(applied(database), upgraded)
