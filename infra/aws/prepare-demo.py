"""Prepare a synthetic tenant for an explicit, operator-run PostgreSQL transaction."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import secrets
import struct
from uuid import NAMESPACE_URL, uuid5


ITERATIONS = 100_000


def identity_v3(password):
    salt = secrets.token_bytes(16)
    key = hashlib.pbkdf2_hmac("sha512", password.encode(), salt, ITERATIONS, 32)
    payload = b"\x01" + struct.pack(">III", 2, ITERATIONS, len(salt)) + salt + key
    return base64.b64encode(payload).decode("ascii")


def pilot_fixture(environment):
    slug = f"modo20-demo-{environment}"
    keys = {
        key: str(uuid5(NAMESPACE_URL, f"https://modoclinica.com/{slug}/{key}"))
        for key in (
            "clinic",
            "unit",
            "dentist",
            "procedure",
            "patient",
            "operator",
            "admin",
            "reception",
            "dentist_user",
        )
    }
    credentials = {
        role: {
            "email": f"{role}.{environment}@demo.modoclinica.example.test",
            "password": secrets.token_urlsafe(30),
        }
        for role in ("operator", "admin", "reception", "dentist")
    }
    for role, account in credentials.items():
        keys[f"{role}_email"] = account["email"]
        keys[f"{role}_hash"] = identity_v3(account["password"])
    keys["slug"] = slug
    keys["production"] = str(environment == "prod").lower()
    return keys, {"clinicId": keys["clinic"], "slug": slug, "accounts": credentials}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("environment", choices=("dev", "prod"))
    parser.add_argument(
        "directory", type=Path, help="a new private directory outside the repository"
    )
    options = parser.parse_args()
    output = options.directory.resolve()
    if output.is_relative_to(Path(__file__).resolve().parents[2]):
        parser.error("Use a new private directory outside the repository.")
    output.mkdir(mode=0o700)
    keys, accounts = pilot_fixture(options.environment)
    variables = "\n".join(f"\\set {key} '{value}'" for key, value in keys.items())
    sql = Path(__file__).with_name("demo-fixture.sql").read_text(encoding="utf-8")
    (output / "fixture.sql").write_text(variables + "\n" + sql, encoding="utf-8")
    (output / "access.json").write_text(
        json.dumps(accounts, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"Fixture preparada para {options.environment}. Os dados de acesso foram gravados em access.json."
    )


if __name__ == "__main__":
    main()
