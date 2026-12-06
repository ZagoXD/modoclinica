"""Transport and synthetic test helpers shared by the HTTP suites."""

import base64
import hashlib
import hmac
import json
import os
import re
import time
from copy import copy
from http.cookiejar import CookieJar
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener


BASE = os.environ.get("ODONTO_API_URL", "http://127.0.0.1:8080/api/v1")
MAILPIT = os.environ.get("ODONTO_MAILPIT_URL", "http://127.0.0.1:8025")
INVENTORY = (
    Path(__file__).resolve().parents[2] / "docs/inventario-testes-modoclinica.md"
)


def documented_operations():
    return re.findall(
        r"^\| ([A-Z]+-\d+) \| `(GET|POST|PUT|DELETE|PATCH) /api/v1([^\x60]+)`",
        INVENTORY.read_text(encoding="utf-8"),
        re.MULTILINE,
    )


def totp(secret):
    remaining = 30 - time.time() % 30
    if remaining < 2:
        time.sleep(remaining + 0.1)
    time_step = int(time.time()) // 30
    digest = hmac.new(
        base64.b32decode(secret), time_step.to_bytes(8, "big"), hashlib.sha1
    ).digest()
    offset = digest[-1] & 15
    value = int.from_bytes(digest[offset : offset + 4], "big") & 0x7FFFFFFF
    return f"{value % 1000000:06d}"


class Client:
    def __init__(self, base_url=BASE):
        self.base_url = base_url
        self.cookies = CookieJar()
        self.opener = build_opener(HTTPCookieProcessor(self.cookies))
        self.session_token = None

    def copy_session(self):
        other = Client(self.base_url)
        for cookie in self.cookies:
            other.cookies.set_cookie(copy(cookie))
        return other

    def request(self, path, method="GET", body=None, request_header=True):
        headers = {"Accept": "application/json"}
        if self.session_token is not None:
            headers["Cookie"] = f"odonto_session={self.session_token}"
        if request_header:
            headers["X-Odonto-Request"] = "1"
        if body is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        try:
            response = self.opener.open(
                Request(
                    self.base_url + path, data=body, headers=headers, method=method
                ),
                timeout=8,
            )
        except HTTPError as error:
            response = error
        with response:
            payload = response.read()
            self.response_headers = response.headers
            return response.status, json.loads(payload) if payload else None

    def login(self, email, password="Demo-local-only-2026!"):
        return self.request(
            "/auth/login", "POST", {"email": email, "password": password}
        )
