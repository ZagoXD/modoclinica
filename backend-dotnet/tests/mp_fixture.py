"""Mercado Pago responses for the disposable checkout contract."""

from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hashlib
import json
from threading import Condition
from urllib.parse import parse_qs, urlsplit


resources = {}
reads = {}
writes = {}
changed = Condition()
regulatory = "/v2/RegulatoryCompliance/"
fixture_account = "AC" + "1" * 32
fixture_bundle = "BU" + "2" * 32


class Handler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        endpoint = urlsplit(self.path).path.lstrip("/").partition("/")[0]
        self.log_message("%s /%s %s", self.command, endpoint, str(code))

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
        elif self.path == "/v1/PhoneNumbers/Countries/BR":
            self.reply(
                200,
                {
                    "price_unit": "USD",
                    "phone_number_prices": [
                        {"number_type": "local", "current_price": "4"}
                    ],
                },
            )
        elif "/AvailablePhoneNumbers/BR/Local.json?" in self.path:
            prefix = parse_qs(urlsplit(self.path).query)["Contains"][0].rstrip("*")
            self.reply(
                200,
                {"available_phone_numbers": [{"phone_number": prefix + "23980421"}]},
            )
        elif "/IncomingPhoneNumbers.json?" in self.path:
            number = parse_qs(urlsplit(self.path).query)["PhoneNumber"][0]
            self.reply(
                200, {"incoming_phone_numbers": resources.get("line:" + number, [])}
            )
        elif self.path.startswith(regulatory):
            default_requirements = {
                "sid": "RN" + "3" * 32,
                "requirements": {
                    "end_user": [
                        {"fields": ["business_name", "business_registration_number"]}
                    ],
                    "supporting_document": [
                        [
                            {
                                "requirement_name": "business",
                                "name": "Registro empresarial",
                                "accepted_documents": [
                                    {
                                        "type": "business_registration",
                                        "name": "Registro comercial",
                                        "fields": ["business_name"],
                                    }
                                ],
                            },
                            {
                                "requirement_name": "address",
                                "name": "Endereço",
                                "accepted_documents": [
                                    {
                                        "type": "utility_bill",
                                        "name": "Conta de consumo",
                                        "fields": ["address_sids"],
                                    }
                                ],
                            },
                        ]
                    ],
                },
            }
            self.reply(
                200, resources.get(self.path, {"results": [default_requirements]})
            )
        elif self.path.startswith("/client/v4/"):
            result = resources.get(
                self.path, {"used": 1} if self.path.endswith("/quota") else []
            )
            self.reply(503, {}) if result is None else self.reply(
                200, {"success": True, "result": result}
            )
        elif self.path.startswith("/dns-query?"):
            fields = parse_qs(urlsplit(self.path).query)
            name = fields["name"][0]
            query = fields["type"][0]
            answer = resources.get(f"dns:{query}:{name}", {"Status": 3})
            self.reply(503 if answer is None else 200, answer)
        elif self.path.startswith(("/fixtures/read-count?", "/fixtures/write-count?")):
            path = parse_qs(urlsplit(self.path).query)["path"][0]
            with changed:
                counters = (
                    reads if self.path.startswith("/fixtures/read-count?") else writes
                )
                count = counters.get(path, 0)
            self.reply(200, count)
        elif self.headers.get("Authorization") != "Bearer fixture-token":
            self.reply(401, {})
        elif self.path == "/users/me":
            self.reply(200, {"id": 7, "tags": ["test_user"]})
        else:
            with changed:
                reads[self.path] = reads.get(self.path, 0) + 1
                identifier = self.path.removeprefix("/preapproval/")
                if (
                    writes.get(self.path, 0)
                    and resources.get(f"/fixtures/cancel-behavior/{identifier}")
                    == "timeout_after_commit"
                ):
                    changed.wait_for(
                        lambda: (
                            f"/fixtures/release-cancel-read/{identifier}" in resources
                        ),
                        timeout=6,
                    )
                status, value = (
                    (200, resources[self.path]) if self.path in resources else (404, {})
                )
            self.reply(status, value)

    def do_POST(self):
        body = self.request_body()
        if self.path.startswith(regulatory) or self.path.endswith(
            ("/Addresses.json", "/IncomingPhoneNumbers.json")
        ):
            self.regulatory_post(body)
            return
        data = json.loads(body)
        if self.path == "/fixtures":
            with changed:
                resources.update(data)
                changed.notify_all()
            self.reply(200, {})
            return
        if self.path.startswith("/client/v4/"):
            self.cloudflare_post(data)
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
        card_token = data.get("card_token_id")
        if card_token is not None and (
            data["status"] != "authorized" or card_token != "fixture_token_approved"
        ):
            self.reply(400, {"error": "card_token_rejected"})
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
        checkout_url = f"https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id={identifier}"
        with changed:
            resources[f"/preapproval/{identifier}"] = {
                "id": identifier,
                "collector_id": 7,
                "external_reference": data["external_reference"],
                "status": data["status"],
                "auto_recurring": data["auto_recurring"],
            }
        self.reply(
            201,
            {"id": identifier}
            if card_token
            else {"id": identifier, "init_point": checkout_url},
        )

    def regulatory_post(self, body):
        with changed:
            writes[self.path] = writes.get(self.path, 0) + 1
        if self.path.endswith("/IncomingPhoneNumbers.json"):
            fields = parse_qs(body.decode())
            if fields.get("BundleSid") != [fixture_bundle] or fields.get(
                "AddressSid"
            ) != ["AD" + "4" * 32]:
                self.reply(400, {})
                return
            info = {
                "sid": "PN" + "7" * 32,
                "phone_number": fields["PhoneNumber"][0],
                "friendly_name": fields["FriendlyName"][0],
            }
            resources["line:" + info["phone_number"]] = [info]
            self.reply(201, info)
        elif self.path == regulatory + "Bundles":
            self.reply(201, {"sid": fixture_bundle})
        elif self.path.endswith("/Addresses.json"):
            self.reply(201, {"sid": "AD" + "4" * 32})
        elif self.path == regulatory + "EndUsers":
            self.reply(201, {"sid": "IT" + "5" * 32})
        elif self.path == regulatory + "SupportingDocuments":
            if resources.get("regulatory_upload_error"):
                self.reply(503, {})
                return
            header = (
                "Content-Type: " + self.headers["Content-Type"] + "\r\n\r\n"
            ).encode()
            parts = {
                part.get_param("name", header="content-disposition"): part
                for part in BytesParser(policy=default)
                .parsebytes(header + body)
                .iter_parts()
            }
            if (
                set(parts) != {"Type", "FriendlyName", "Attributes", "File"}
                or not parts["File"].get_payload(decode=True).startswith(b"%PDF-")
                or parts["File"].get_filename() != "documento.pdf"
            ):
                self.reply(400, {})
                return
            self.reply(201, {"sid": "RD" + "6" * 32})
        elif self.path.endswith("/Evaluations"):
            self.reply(
                201, {"status": resources.get("regulatory_evaluation", "compliant")}
            )
        elif self.path.endswith("/ItemAssignments"):
            self.reply(201, {})
        else:
            self.reply(200, {"status": "pending-review"})

    def cloudflare_post(self, data):
        name = data.get("name", data.get("hostname"))
        if self.path.endswith("/registrar/domain-check"):
            self.reply(
                200,
                {
                    "success": True,
                    "result": {
                        "domains": [
                            resources.get(
                                "registrar:" + domain,
                                {
                                    "name": domain,
                                    "registrable": False,
                                    "reason": "domain_unavailable",
                                },
                            )
                            for domain in data["domains"]
                        ]
                    },
                },
            )
            return
        if self.path.endswith("/registrar/registrations"):
            hostname = data["domain_name"]
            if (
                self.headers.get("Authorization") != "Bearer fixture-registrar-token"
                or data["auto_renew"]
                or data["years"] != 1
            ):
                self.reply(400, {})
                return
            with changed:
                writes[self.path] = writes.get(self.path, 0) + 1
            if resources.get("registrar:reject:" + hostname):
                self.reply(400, {})
                return
            if resources.get("registrar:timeout:" + hostname):
                self.reply(503, {})
                return
            self.reply(202, {"success": True, "result": {"state": "pending"}})
            return
        if self.path == "/client/v4/zones":
            host = {
                "id": "c" * 32,
                "name": name,
                "status": "pending",
                "name_servers": ["a.ns.cloudflare.com", "b.ns.cloudflare.com"],
            }
            resources[f"{self.path}?name={name}&account.id={'a' * 32}"] = [host]
        elif self.path.endswith("/custom_hostnames"):
            host = {
                "id": hashlib.sha256(name.encode()).hexdigest()[:32],
                "hostname": name,
                "status": "pending",
                "custom_origin_server": data["custom_origin_server"],
                "ssl": {"status": "pending_validation"},
            }
            resources[f"{self.path}?hostname={name}"] = [host]
        elif self.path.endswith("/dns_records"):
            host = {"name": name, "type": data["type"], "content": data["content"]}
            resources[f"{self.path}?name={name}"] = [host]
        else:
            self.reply(404, {})
            return
        self.reply(200, {"success": True, "result": host})

    def do_PUT(self):
        if (
            not self.path.startswith("/preapproval/")
            or self.headers.get("Authorization") != "Bearer fixture-token"
        ):
            self.reply(404, {})
            return
        data = json.loads(self.request_body())
        if data != {"status": "cancelled"} and set(data) != {"auto_recurring"}:
            self.reply(400, {})
            return
        identifier = self.path.removeprefix("/preapproval/")
        with changed:
            writes[self.path] = writes.get(self.path, 0) + 1
            current = resources.get(self.path)
            behavior = resources.get(f"/fixtures/cancel-behavior/{identifier}")
            if current is not None and behavior != "still_pending":
                if "auto_recurring" in data:
                    current = {**current, "auto_recurring": data["auto_recurring"]}
                else:
                    current = {**current, "status": "cancelled"}
                resources[self.path] = current
            if behavior == "timeout_after_commit":
                changed.wait_for(
                    lambda: f"/fixtures/release-cancel/{identifier}" in resources,
                    timeout=9,
                )
        if current is None:
            self.reply(404, {})
        else:
            try:
                self.reply(200, current)
            except (BrokenPipeError, ConnectionResetError):
                return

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
