"""Check whether targeted regressions in a disposable checkout are detected."""

from dataclasses import dataclass
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Mutation:
    tag: str
    file: str
    original: str
    replacement: str
    suite: str
    selector: str


MUTATIONS = (
    Mutation(
        "QT-04 notes require a grant",
        "Identity/Actor.cs",
        'Role == "reception" && NotesAccess',
        'Role == "reception"',
        "unit",
        "AuthorizationTests",
    ),
    Mutation(
        "QT-03 TOTP replay is rejected",
        "Identity/Authenticator.cs",
        "step <= (last ?? -1)",
        "step < (last ?? -1)",
        "unit",
        "AuthenticatorTests",
    ),
    Mutation(
        "QT-05 grace ends after seven days",
        "Billing/BillingRules.cs",
        '0 => "active", <= 7 => "grace"',
        '0 => "active", <= 8 => "grace"',
        "unit",
        "BillingRulesTests",
    ),
    Mutation(
        "QT-08 configured price wins over base",
        "Clinics/PriceEndpoints.cs",
        "matched?.Amount ?? placement.Procedure.BasePrice",
        "placement.Procedure.BasePrice",
        "http",
        "contract_clinic.ClinicRulesContract.test_CL_07_reconfirm_mutated_quote_and_freeze_existing_booking",
    ),
    Mutation(
        "QT-10 future appointment cannot be completed",
        "Clinics/AppointmentLifecycle.cs",
        "&& old.Start > now.UtcDateTime",
        "&& old.Start < now.UtcDateTime",
        "http",
        "BillingContract.test_catalog_and_idempotent_simulator",
    ),
    Mutation(
        "QT-05 older billing events cannot override current state",
        "Billing/BillingEndpoints.cs",
        "input.Sequence <= current.LastSequence",
        "input.Sequence == current.LastSequence",
        "http",
        "BillingContract.test_catalog_and_idempotent_simulator",
    ),
)


def run(argv, cwd):
    return subprocess.run(
        argv,
        cwd=cwd,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=300,
        stdin=subprocess.DEVNULL,
    )


def unit_test(workspace, results, selector):
    command = [
        "dotnet",
        "test",
        "Odonto.slnx",
        "-c",
        "Release",
        "--no-restore",
        "--filter",
        f"FullyQualifiedName~{selector}",
        "--logger",
        "trx;LogFileName=result.trx",
        "--results-directory",
        str(results),
    ]
    result = run(command, workspace / "backend-dotnet")
    report = results / "result.trx"
    if not report.is_file():
        raise RuntimeError(result.stdout + result.stderr)
    counts = ET.parse(report).find(".//{*}Counters")
    if counts is None or int(counts.attrib["executed"]) == 0:
        raise RuntimeError(f"No unit cases executed for {selector}")
    if result.returncode != 0 and int(counts.attrib["failed"]) == 0:
        raise RuntimeError(result.stdout + result.stderr)
    return result.returncode != 0


def http_test(workspace, selector):
    command = [
        sys.executable,
        "backend-dotnet/tests/run_stack.py",
        "--port",
        "18980",
        "http",
        "-v",
        selector,
    ]
    result = run(command, workspace)
    if result.returncode == 0:
        return False
    logs = result.stdout + result.stderr
    if "\nFAIL: " in logs and "\nAssertionError: " in logs and "\nERROR: " not in logs:
        return True
    raise RuntimeError(logs)


def main():
    revision = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
    ).strip()
    archive = subprocess.check_output(["git", "archive", revision], cwd=ROOT)
    evidence = []
    with TemporaryDirectory(prefix="modo-mutations-") as folder:
        workspace = Path(folder)
        with tarfile.open(fileobj=io.BytesIO(archive)) as snapshot:
            snapshot.extractall(workspace, filter="data")
        restored = run(
            ["dotnet", "restore", "Odonto.slnx", "--locked-mode"],
            workspace / "backend-dotnet",
        )
        if restored.returncode:
            raise RuntimeError(restored.stdout + restored.stderr)
        baselines = set()
        for index, mutation in enumerate(MUTATIONS, 1):
            selector = mutation.selector

            def execute(label):
                if mutation.suite == "unit":
                    return unit_test(
                        workspace, workspace / "reports" / f"{index}-{label}", selector
                    )
                return http_test(workspace, selector)

            if selector not in baselines:
                if execute("baseline"):
                    raise RuntimeError(f"Unmodified baseline failed: {selector}")
                baselines.add(selector)
            path = workspace / "backend-dotnet/src/Odonto.Api" / mutation.file
            original = path.read_text(encoding="utf-8")
            if original.count(mutation.original) != 1:
                raise RuntimeError(f"Update the mutation for {mutation.tag}")
            try:
                path.write_text(
                    original.replace(mutation.original, mutation.replacement, 1),
                    encoding="utf-8",
                )
                detected = execute("mutated")
            finally:
                path.write_text(original, encoding="utf-8")
            evidence.append(
                {
                    "rule": mutation.tag,
                    "suite": mutation.suite,
                    "selector": selector,
                    "detected": detected,
                }
            )
            print(
                f"{mutation.tag}: {'detectada' if detected else 'sobreviveu'}",
                file=sys.stderr,
            )
    detected = sum(item["detected"] for item in evidence)
    print(
        json.dumps(
            {
                "revision": revision,
                "detected": detected,
                "total": len(evidence),
                "results": evidence,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return int(detected * 100 < len(evidence) * 80)


if __name__ == "__main__":
    raise SystemExit(main())
