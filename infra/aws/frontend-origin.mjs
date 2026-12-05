import { existsSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import next from "next";

const tlsDirectory = "/tls/origin";
const hostname = "0.0.0.0";
const httpsPort = 3443;
const app = next({ dev: false, hostname, port: httpsPort });
const handle = app.getRequestHandler();

await app.prepare();
createHttpsServer(
  {
    cert: readFileSync(`${tlsDirectory}/server.crt`),
    key: readFileSync(`${tlsDirectory}/server.key`),
    minVersion: "TLSv1.2",
  },
  handle,
).listen(httpsPort, hostname);

// Usado somente durante a troca da rota gerenciada do Tunnel.
if (existsSync(`${tlsDirectory}/allow-http`)) {
  createHttpServer(handle).listen(3000, hostname);
}
