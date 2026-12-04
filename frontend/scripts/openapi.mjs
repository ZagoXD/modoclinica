import { readFile, writeFile } from "node:fs/promises";
import openapiTS, { astToString } from "openapi-typescript";

const snapshot = new URL("../src/shared/api/openapi.json", import.meta.url);
const generated = new URL(
  "../src/shared/api/openapi.generated.ts",
  import.meta.url,
);

// The address advertised by ASP.NET depends on the port serving the document.
function canonical(document) {
  delete document.servers;
  return JSON.stringify(document, null, 2) + "\n";
}

const [mode, address = "http://localhost:8080/openapi/v1.json"] =
  process.argv.slice(2);
if (mode === "update") {
  const response = await fetch(address, { signal: AbortSignal.timeout(10000) });
  if (!response.ok)
    throw new Error(`OpenAPI HTTP ${response.status}: ${address}`);
  await writeFile(snapshot, canonical(await response.json()));
}

const document = JSON.parse(await readFile(snapshot, "utf8"));
const types =
  "// Gerado com npm run openapi:update.\n" +
  astToString(await openapiTS(document));
if (mode === "update") {
  await writeFile(generated, types);
} else if (mode === "check") {
  if ((await readFile(generated, "utf8")).replaceAll("\r\n", "\n") !== types) {
    throw new Error(
      "Tipos do OpenAPI divergentes. Execute npm run openapi:update.",
    );
  }
} else {
  throw new Error("Use openapi:update ou openapi:check.");
}
