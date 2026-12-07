"""Run HTTP or browser acceptance in a disposable, synthetic Compose project."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
from urllib.request import urlopen
from uuid import uuid4


ROOT = Path(__file__).resolve().parents[2]


def wait_for(url):
    deadline = time.monotonic() + 60
    while True:
        try:
            with urlopen(url, timeout=3) as response:
                if response.status == 200:
                    return
        except OSError as error:
            if time.monotonic() >= deadline:
                raise RuntimeError(f"Service did not become ready: {url}") from error
        time.sleep(0.25)


def run_stack(suite, port, arguments, coverage=None):
    project = f"modo-test-{uuid4().hex[:12]}"
    api = f"http://127.0.0.1:{port}"
    browser = f"http://localhost:{port + 1}"
    mail = f"http://127.0.0.1:{port + 2}"
    env = {
        **os.environ,
        "ODONTO_DOTNET_PORT": str(port),
        "ODONTO_FRONTEND_PORT": str(port + 1),
        "ODONTO_MAILPIT_PORT": str(port + 2),
        "ODONTO_PUBLIC_ORIGIN": browser,
        "ODONTO_API_URL": api + "/api/v1",
        "ODONTO_MAILPIT_URL": mail,
        "MODO_BROWSER_URL": browser,
        "MODO_MAILPIT_URL": mail,
        "MODO_TEST_PROJECT": project,
    }
    compose = ["docker", "compose", "-p", project]
    fixture = suite in ("provider", "whatsapp")
    if coverage is not None or fixture:
        compose += ["-f", "compose.yaml"]
    if coverage is not None:
        compose += ["-f", "backend-dotnet/tests/coverage.compose.yaml"]
    if fixture:
        compose += ["-f", "backend-dotnet/tests/provider.compose.yaml"]
        if suite == "whatsapp":
            compose += ["-f", "backend-dotnet/tests/twilio.compose.yaml"]
        env["MODO_TEST_PROVIDER_URL"] = f"http://127.0.0.1:{port + 3}"
        env["MODO_TEST_PROVIDER_PORT"] = str(port + 3)

    def run(command, *, cwd=ROOT, check=True, capture=False):
        return subprocess.run(
            command,
            cwd=cwd,
            env=env,
            check=check,
            timeout=600,
            stdin=subprocess.DEVNULL,
            capture_output=capture,
            encoding="utf-8" if capture else None,
        )

    try:
        services = ["frontend" if suite == "browser" else "api"]
        run([*compose, "up", "--build", "-d", *services])
        wait_for(api + "/health/ready")
        if suite != "browser":
            if fixture:
                wait_for(env["MODO_TEST_PROVIDER_URL"] + "/health")
            script = {
                "provider": "contract_mp_provider.py",
                "whatsapp": "contract_twilio_provider.py",
            }.get(suite, "http_contract.py")
            run([sys.executable, "backend-dotnet/tests/" + script, *arguments])
            if coverage is not None:
                run(
                    [
                        *compose,
                        "exec",
                        "-T",
                        "api",
                        "sh",
                        "-c",
                        'kill -TERM "$(cat /tmp/odonto-api.pid)"',
                    ]
                )
                container = run(
                    [*compose, "ps", "-a", "-q", "api"], capture=True
                ).stdout.strip()
                status = run(["docker", "wait", container], capture=True).stdout.strip()
                if status != "0":
                    raise RuntimeError(f"Coverage process exited with status {status}")
                coverage.parent.mkdir(parents=True, exist_ok=True)
                run([*compose, "cp", "api:/tmp/http-coverage.json", str(coverage)])
        else:
            wait_for(browser + "/api/v1/version")
            npm = shutil.which("npm")
            if not npm:
                raise RuntimeError("npm is required for browser acceptance")
            extra = ["--", *arguments] if arguments else []
            run([npm, "run", "test:e2e", *extra], cwd=ROOT / "frontend")
            if report := env.get("MODO_BROWSER_REPORT"):
                stats = json.loads(Path(report).read_text(encoding="utf-8"))["stats"]
                if not stats["expected"] or any(
                    stats[k] for k in ("skipped", "flaky", "unexpected")
                ):
                    raise RuntimeError(
                        f"Browser acceptance lacks passing evidence for every case: {stats}"
                    )
    except (subprocess.SubprocessError, RuntimeError):
        run([*compose, "ps", "--all"], check=False)
        if suite == "provider":
            run([*compose, "logs", "--tail", "400", "provider-fixture"], check=False)
        raise
    finally:
        failed = sys.exc_info()[0] is not None
        run([*compose, "down", "--volumes", "--rmi", "local"], check=not failed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18080, help="first of three ports")
    parser.add_argument(
        "--coverage",
        type=lambda p: Path(p).resolve(),
        help="write HTTP API coverage as Coverlet JSON",
    )
    parser.add_argument(
        "suite", choices=("http", "provider", "whatsapp", "browser", "all")
    )
    parser.add_argument("arguments", nargs=argparse.REMAINDER)
    options = parser.parse_args()
    if not 1024 <= options.port <= 65532:
        parser.error("--port must allow four consecutive unprivileged ports")
    if options.suite == "all" and options.arguments:
        parser.error("test selectors require a single suite")
    if options.coverage is not None and options.suite not in (
        "http",
        "provider",
        "whatsapp",
    ):
        parser.error("--coverage applies to the HTTP and provider suites")
    suites = (
        ("http", "provider", "whatsapp", "browser")
        if options.suite == "all"
        else (options.suite,)
    )
    for suite in suites:
        run_stack(suite, options.port, options.arguments, options.coverage)


if __name__ == "__main__":
    main()
