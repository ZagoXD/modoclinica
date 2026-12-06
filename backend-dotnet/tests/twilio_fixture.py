"""Only the local WhatsApp contract can send to this Twilio fixture."""

from base64 import b64encode
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from time import monotonic
from urllib.parse import parse_qs, urlencode
from urllib.request import Request, urlopen


ACCOUNT = "AC00000000000000000000000000000001"
TOKEN = "fixture-twilio-token"
ORIGIN = "https://modoclinica.com"
STATUS = "/api/v1/webhooks/twilio/status"
INBOUND = "/api/v1/webhooks/twilio/inbound"
MESSAGES = []
ATTEMPTS = []
OUTCOMES = []
LOCAL_PRICE = ["4.25"]
next_sid = 1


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
    def reply(self, status, value, retry_after=None):
        payload = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        if retry_after is not None:
            self.send_header("Retry-After", str(retry_after))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, {})
        elif self.path == "/fixtures/messages":
            self.reply(200, MESSAGES)
        elif self.path == "/fixtures/attempts":
            self.reply(200, ATTEMPTS)
        elif self.path.startswith(
            f"/2010-04-01/Accounts/{ACCOUNT}/AvailablePhoneNumbers/BR/Local.json"
        ):
            area = parse_qs(self.path.split("?", 1)[1])["Contains"][0][3:5]
            if area == "19":
                self.reply(503, {})
            elif area == "20":
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"malformed")
            elif area == "18":
                self.reply(200, {"available_phone_numbers": []})
            else:
                self.reply(
                    200,
                    {
                        "available_phone_numbers": [
                            {"phone_number": None},
                            {"phone_number": "+12125550101"},
                            {"phone_number": f"+55{area}40002001"},
                        ]
                    },
                )
        elif self.path == "/v1/PhoneNumbers/Countries/BR":
            self.reply(
                200,
                {
                    "price_unit": "USD",
                    "phone_number_prices": [
                        {"number_type": "mobile", "current_price": "7.5"},
                        *(
                            {"number_type": "local", "current_price": value}
                            for value in LOCAL_PRICE
                        ),
                    ],
                },
            )
        else:
            self.reply(404, {})

    def do_POST(self):
        if self.path == "/fixtures/local-price":
            body = self.rfile.read(int(self.headers["Content-Length"]))
            LOCAL_PRICE[:] = json.loads(body)
            self.reply(200, {})
            return
        if self.path == "/fixtures/reset":
            body = self.rfile.read(int(self.headers["Content-Length"]))
            MESSAGES.clear()
            ATTEMPTS.clear()
            OUTCOMES[:] = json.loads(body)
            self.reply(200, {})
            return
        auth = b64encode(f"{ACCOUNT}:{TOKEN}".encode()).decode()
        if (
            self.path != f"/2010-04-01/Accounts/{ACCOUNT}/Messages.json"
            or self.headers.get("Authorization") != f"Basic {auth}"
        ):
            self.reply(401, {})
            return
        body = self.rfile.read(int(self.headers["Content-Length"])).decode()
        fields = {key: values[0] for key, values in parse_qs(body).items()}
        outcome = OUTCOMES.pop(0) if OUTCOMES else 201
        if isinstance(outcome, int):
            outcome = {"status": outcome, "retry_after": 3}
        status = outcome["status"]
        ATTEMPTS.append({"status": status, "at": monotonic()})
        if status == 429:
            retry_after = outcome.get("retry_after")
            if retry_after == "date":
                retry_after = format_datetime(
                    datetime.now(UTC) + timedelta(seconds=1), usegmt=True
                )
            self.reply(429, {"code": 20429}, retry_after=retry_after)
            return
        if status != 201 or "body" in outcome:
            self.reply(status, outcome.get("body", {}))
            return
        global next_sid
        sid = f"SM{next_sid:032x}"
        next_sid += 1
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
