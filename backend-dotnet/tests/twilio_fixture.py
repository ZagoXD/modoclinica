"""Only the local WhatsApp contract can send to this Twilio fixture."""

from base64 import b64encode
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from urllib.parse import parse_qs, urlencode
from urllib.request import Request, urlopen


ACCOUNT = "AC00000000000000000000000000000001"
TOKEN = "fixture-twilio-token"
ORIGIN = "https://modoclinica.com"
STATUS = "/api/v1/webhooks/twilio/status"
INBOUND = "/api/v1/webhooks/twilio/inbound"
MESSAGES = []


def callback_request(origin, path, fields, signature_origin=ORIGIN, token=TOKEN):
    canonical = (
        signature_origin + path + "".join(key + fields[key] for key in sorted(fields))
    )
    signature = b64encode(
        hmac.new(token.encode(), canonical.encode(), hashlib.sha1).digest()
    ).decode()
    return Request(
        origin + path,
        urlencode(fields).encode(),
        {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signature,
        },
    )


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
            self.reply(200, {})
        elif self.path == "/fixtures/messages":
            self.reply(200, MESSAGES)
        else:
            self.reply(404, {})

    def do_POST(self):
        auth = b64encode(f"{ACCOUNT}:{TOKEN}".encode()).decode()
        if (
            self.path != f"/2010-04-01/Accounts/{ACCOUNT}/Messages.json"
            or self.headers.get("Authorization") != f"Basic {auth}"
        ):
            self.reply(401, {})
            return
        body = self.rfile.read(int(self.headers["Content-Length"])).decode()
        fields = {key: values[0] for key, values in parse_qs(body).items()}
        sid = f"SM{len(MESSAGES) + 1:032x}"
        MESSAGES.append({**fields, "sid": sid})
        event = {
            "AccountSid": ACCOUNT,
            "MessageSid": sid,
            "MessageStatus": "delivered",
            "From": fields["From"],
            "To": fields["To"],
        }
        with urlopen(
            callback_request("http://api:8080", STATUS, event), timeout=4
        ) as response:
            if response.status != 204:
                raise RuntimeError(
                    "Status callback must be accepted before the send response"
                )
        self.reply(201, {"sid": sid})


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
