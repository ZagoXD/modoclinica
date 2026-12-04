"""Database tools restricted to disposable Compose test projects."""

import os
import re
import subprocess
from pathlib import Path


def compose_command():
    project = os.environ.get("MODO_TEST_PROJECT", "")
    if not re.fullmatch(r"modo-test-[0-9a-f]{12}", project):
        raise RuntimeError("Use run_stack.py for disposable PostgreSQL fixtures")
    return ["compose", "-p", project]


def docker(*args, content=None, check=True):
    return subprocess.run(
        ["docker", *args],
        input=content,
        capture_output=True,
        encoding="utf-8",
        cwd=Path(__file__).resolve().parents[2],
        timeout=45,
        check=check,
    )


def db_tool(*args, content=None, check=True):
    return docker(
        *compose_command(),
        "exec",
        "-T",
        "postgres",
        *args,
        content=content,
        check=check,
    )


def postgres(sql, database="odonto_v1"):
    return db_tool(
        "psql",
        "-XqAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "odonto_local",
        "-d",
        database,
        "-f",
        "-",
        content=sql,
    ).stdout.strip()
