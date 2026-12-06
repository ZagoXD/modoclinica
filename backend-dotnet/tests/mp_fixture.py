"""Mercado Pago responses for the disposable checkout contract."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from threading import Condition
from urllib.parse import parse_qs, urlsplit


resources = {}
reads = {}
changed = Condition()


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, value):
        payload = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, {"ready": True})
        elif self.path.startswith("/fixtures/read-count?"):
            path = parse_qs(urlsplit(self.path).query)["path"][0]
            with changed:
                count = reads.get(path, 0)
            self.reply(200, count)
        elif self.headers.get("Authorization") != "Bearer fixture-token":
            self.reply(401, {})
        elif self.path == "/users/me":
            self.reply(200, {"id": 7, "tags": ["test_user"]})
        else:
            with changed:
                reads[self.path] = reads.get(self.path, 0) + 1
                status, value = (
                    (200, resources[self.path]) if self.path in resources else (404, {})
                )
            self.reply(status, value)

    def do_POST(self):
        data = json.loads(self.request_body())
        if self.path == "/fixtures":
            with changed:
                resources.update(data)
                changed.notify_all()
            self.reply(200, {})
            return
        if (
            self.path != "/preapproval"
            or self.headers.get("Authorization") != "Bearer fixture-token"
        ):
            self.reply(404, {})
            return
        if data["payer_email"] == "timeout@testuser.com":
            self.reply(503, {})
            return
        if data["payer_email"] == "malformed@testuser.com":
            self.reply(201, [])
            return
        identifier = data["external_reference"].replace("-", "")
        if data["payer_email"] == "controlled@testuser.com":
            with changed:
                released = changed.wait_for(
                    lambda: f"/fixtures/release/{identifier}" in resources, timeout=7
                )
            if not released:
                self.reply(503, {})
                return
        self.reply(
            201,
            {
                "id": identifier,
                "init_point": f"https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id={identifier}",
            },
        )

    def request_body(self):
        if self.headers.get("Transfer-Encoding") != "chunked":
            return self.rfile.read(int(self.headers["Content-Length"]))
        chunks = []
        while size := int(self.rfile.readline(), 16):
            chunks.append(self.rfile.read(size))
            self.rfile.readline()
        return b"".join(chunks)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
