"""Exercise throughput and restore on synthetic disposable Compose projects."""

import concurrent.futures
import datetime
import hashlib
import json
import math
import os
import socket
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend-dotnet/tests"))
from http_support import Client  # noqa: E402


def run(components, **options):
    return subprocess.run(components, cwd=ROOT, check=True, **options)


def compose(project, *args, **options):
    return run(
        [
            "docker",
            "compose",
            "--progress",
            "quiet",
            "-p",
            project,
            "-f",
            "compose.yaml",
            *args,
        ],
        **options,
    )


def psql(project, *args, **options):
    return compose(
        project,
        "exec",
        "-T",
        "postgres",
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "odonto_local",
        "-d",
        "odonto_v1",
        *args,
        **options,
    )


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return str(sock.getsockname()[1])


def ready(base):
    for _ in range(50):
        try:
            with urllib.request.urlopen(base + "/health/ready", timeout=3) as response:
                if response.status == 200:
                    return
        except (OSError, urllib.error.URLError):
            time.sleep(0.5)
    raise RuntimeError("A API do ensaio não ficou pronta.")


def local_id(value):
    return str(
        uuid.UUID(hashlib.md5(value.encode(), usedforsecurity=False).hexdigest())
    )


def timed(job):
    client, path, method, payload, expected = job
    start = time.monotonic()
    status, _ = client.request(path, method, payload)
    if status != expected:
        raise RuntimeError(
            f"Resposta inesperada na carga: {status}, esperado {expected}."
        )
    return (time.monotonic() - start) * 1000


def p95(samples):
    return round(sorted(samples)[math.ceil(len(samples) * 0.95) - 1], 1)


def test_load(base):
    now = datetime.datetime.now(datetime.timezone.utc)
    period = urllib.parse.urlencode(
        {
            "from": (now - datetime.timedelta(days=130)).isoformat(),
            "until": (now - datetime.timedelta(days=125)).isoformat(),
        }
    )
    clients = []
    writes = []
    for clinic in range(1, 11):
        client = Client(base + "/api/v1")
        status, _ = client.login(f"bench-{clinic}@example.test")
        if status != 204:
            raise RuntimeError(f"Login da fixture {clinic} retornou HTTP {status}.")
        clients.append(client)
        context = {
            "patientId": local_id(f"bench patient {clinic}/1"),
            "dentistId": local_id(f"bench dentist {clinic}"),
            "unitId": local_id(f"bench unit {clinic}"),
            "procedureId": local_id(f"bench procedure {clinic}"),
            "mode": "private",
        }
        status, schedule = client.request(
            "/availability",
            "POST",
            {
                "context": context,
                "day": (now.date() + datetime.timedelta(days=10)).isoformat(),
            },
        )
        if status != 200 or len(schedule["slots"]) < 3:
            raise RuntimeError(f"Disponibilidade insuficiente para fixture {clinic}.")
        writes.extend(
            (
                client,
                "/appointments",
                "POST",
                {
                    "context": context,
                    "start": slot["start"],
                    "quoteKey": schedule["quote"]["key"],
                },
                201,
            )
            for slot in schedule["slots"][:3]
        )

    reads = [
        (client, path, "GET", None, 200)
        for _ in range(5)
        for client in clients
        for path in ("/patients", "/appointments?" + period, "/dashboard/summary")
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=30) as pool:
        read_result = p95(list(pool.map(timed, reads)))
        write_result = p95(list(pool.map(timed, writes)))
    return {
        "concurrent_users": 30,
        "read_requests": len(reads),
        "write_requests": len(writes),
        "reads_p95_ms": read_result,
        "writes_p95_ms": write_result,
    }


def snapshot(project):
    statement = """
        SELECT count(*) FROM odonto.clinics;
        SELECT count(*) FROM odonto.patients;
        SELECT count(*) FROM odonto.appointments;
        SELECT count(*) FROM odonto.appointments a
        JOIN odonto.patients p ON p.id=a.patient_id AND p.clinic_id=a.clinic_id AND p.dentist_id=a.dentist_id;
    """
    result = psql(project, "-Atqc", statement, stdout=subprocess.PIPE)
    return [int(value) for value in result.stdout.split()]


def restore_drill(source, target):
    before = snapshot(source)
    start = time.monotonic()
    archive = compose(
        source,
        "exec",
        "-T",
        "postgres",
        "pg_dump",
        "-Fc",
        "-U",
        "odonto_local",
        "-d",
        "odonto_v1",
        stdout=subprocess.PIPE,
    ).stdout
    compose(target, "up", "-d", "--wait", "postgres")
    compose(
        target,
        "exec",
        "-T",
        "postgres",
        "pg_restore",
        "--exit-on-error",
        "--no-owner",
        "-U",
        "odonto_local",
        "-d",
        "odonto_v1",
        input=archive,
    )
    after = snapshot(target)
    if before != after or after[2] != after[3]:
        raise RuntimeError(
            "O restauro divergiu das contagens ou dos vínculos de escopo."
        )
    return {
        "duration_seconds": round(time.monotonic() - start, 2),
        "archive_bytes_in_memory": len(archive),
        "clinics": after[0],
        "patients": after[1],
        "appointments": after[2],
    }


def simulate_incident(project, base):
    marker = "simulacao-dado-privado-" + uuid.uuid4().hex
    client = Client(base + "/api/v1")
    if client.login("bench-1@example.test")[0] != 204:
        raise RuntimeError("A conta sintética do exercício não abriu sessão.")
    if client.request("/patients/search", "POST", {"search": marker})[0] != 200:
        raise RuntimeError("A busca do exercício não respondeu.")
    started = time.monotonic()
    compose(project, "stop", "postgres")
    try:
        try:
            urllib.request.urlopen(base + "/health/ready", timeout=12).close()
            raise RuntimeError("A prontidão não sinalizou o banco indisponível.")
        except urllib.error.HTTPError as error:
            if error.code != 503:
                raise
        with urllib.request.urlopen(base + "/health/live", timeout=8) as response:
            if response.status != 200:
                raise RuntimeError(
                    "O processo deveria permanecer vivo durante a falha."
                )
    finally:
        compose(project, "start", "postgres")
    ready(base)
    logs = compose(project, "logs", "--no-color", "api", stdout=subprocess.PIPE).stdout
    if marker.encode() in logs or b"Route /health/ready completed with 503" not in logs:
        raise RuntimeError(
            "A trilha do alerta está ausente ou inclui conteúdo da busca."
        )
    return {
        "readiness_failure": 503,
        "process_available": True,
        "recovered": True,
        "sanitized_logs": True,
        "duration_seconds": round(time.monotonic() - started, 2),
    }


def main():
    tag = uuid.uuid4().hex[:8]
    source, target = f"odonto-drill-{tag}", f"odonto-restore-{tag}"
    port = free_port()
    os.environ["ODONTO_DOTNET_PORT"] = port
    os.environ["ODONTO_MAILPIT_PORT"] = free_port()
    base = "http://127.0.0.1:" + port
    try:
        compose(source, "up", "-d", "--build", "api")
        try:
            ready(base)
        except RuntimeError:
            compose(source, "logs", "--tail", "35", "api")
            raise
        with (Path(__file__).parent / "fixtures/benchmark.sql").open(
            "rb"
        ) as source_sql:
            psql(source, stdin=source_sql, stdout=subprocess.DEVNULL)
        load = test_load(base)
        restore = restore_drill(source, target)
        incident = simulate_incident(source, base)
        print(
            json.dumps(
                {"load": load, "restore": restore, "incident": incident}, indent=2
            )
        )
        return 0 if load["reads_p95_ms"] <= 500 and load["writes_p95_ms"] <= 800 else 1
    finally:
        for project in (target, source):
            compose(project, "down", "--volumes", "--rmi", "local")


if __name__ == "__main__":
    raise SystemExit(main())
