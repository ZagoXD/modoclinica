"""Mercado Pago responses for the disposable checkout contract."""

from http.server import BaseHTTPRequestHandler, HTTPServer
import json


resources = {}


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
        elif self.headers.get("Authorization") != "Bearer fixture-token":
            self.reply(401, {})
        elif self.path == "/users/me":
            self.reply(200, {"id": 7, "tags": ["test_user"]})
        elif self.path in resources:
            self.reply(200, resources[self.path])
        else:
            self.reply(404, {})

    def do_POST(self):
        data = json.loads(self.request_body())
        if self.path == "/fixtures":
            resources.update(data)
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
    HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
