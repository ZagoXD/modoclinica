import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../storybook-static/", import.meta.url));
const reportDirectory = fileURLToPath(
  new URL("../coverage/storybook-catalog/", import.meta.url),
);
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

export function validateCatalog(index, manifest) {
  const entries = Object.values(index.entries).filter(
    (entry) => entry.type === "story",
  );
  const indexed = new Map(entries.map(({ id, tags }) => [id, tags ?? []]));
  if (!entries.length)
    throw new Error("O índice do Storybook não tem stories executáveis.");
  const covered = new Map();
  for (const { story, cases, width } of manifest) {
    if (covered.has(story))
      throw new Error(`Story duplicada na matriz: ${story}`);
    if (!indexed.has(story))
      throw new Error(`Story ausente do catálogo: ${story}`);
    if (!indexed.get(story).includes("test"))
      throw new Error(`Story ignorada pelos testes: ${story}`);
    if (!indexed.get(story).includes("play-fn"))
      throw new Error(`Story sem asserções em play: ${story}`);
    if (
      !Array.isArray(cases) ||
      !cases.length ||
      cases.some((name) => typeof name !== "string" || !name.trim()) ||
      new Set(cases).size !== cases.length
    )
      throw new Error(`Casos vazios ou duplicados: ${story}`);
    if (width !== undefined && ![360, 768, 1440].includes(width))
      throw new Error(`Largura inválida na matriz: ${story}`);
    covered.set(story, { cases, width });
  }
  const missing = entries
    .filter(({ id }) => !covered.has(id))
    .map(({ id }) => id);
  if (missing.length)
    throw new Error("Stories sem casos na matriz:\n" + missing.join("\n"));
  return entries.map((entry) => ({ ...entry, ...covered.get(entry.id) }));
}

export function validateExecution(entries, report, frontend) {
  const reportsByFile = new Map(
    report.testResults.map(({ name, assertionResults }) => [
      path.resolve(name),
      assertionResults,
    ]),
  );
  const missing = entries.filter(({ importPath, name }) => {
    const results = reportsByFile.get(path.resolve(frontend, importPath)) ?? [];
    return (
      results.filter(
        (result) => result.title === name && result.status === "passed",
      ).length !== 1
    );
  });
  if (missing.length)
    throw new Error(
      "Stories sem execução Vitest aprovada e inequívoca:\n" +
        missing.map(({ id }) => id).join("\n"),
    );
}

export function browserConsoleFailure(message, location, mockedFailures) {
  // Chromium também escreve console.error para respostas de falha esperadas do MSW.
  if (
    /^Failed to load resource: the server responded with a status of (\d+)/.test(
      message,
    )
  ) {
    const status = Number(message.match(/status of (\d+)/)[1]);
    if (mockedFailures.has(`${status} ${location}`)) return false;
  }
  return true;
}

async function serve() {
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(
        new URL(request.url, "http://localhost").pathname,
      );
      const file = path.resolve(
        root,
        "." + (pathname === "/" ? "/index.html" : pathname),
      );
      if (!file.startsWith(root)) throw new Error("Arquivo fora do catálogo.");
      const body = await readFile(file);
      response.writeHead(200, {
        "Content-Type":
          contentTypes[path.extname(file)] ?? "application/octet-stream",
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(
      Number(process.env.STORYBOOK_CATALOG_PORT ?? 0),
      "127.0.0.1",
      resolve,
    );
  });
  return server;
}

async function visitStory(
  browser,
  origin,
  { id, title, name, importPath, cases, width = 1280 },
) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
  });
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  const mockedFailures = new Set();
  await context.route(
    (url) => url.origin !== origin,
    (route) => {
      errors.push(`Requisição externa: ${route.request().url()}`);
      return route.abort();
    },
  );
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error")
      consoleErrors.push([message.text(), message.location().url]);
  });
  page.on("response", (response) => {
    if (response.ok()) return;
    const url = new URL(response.url());
    if (
      response.status() >= 400 &&
      url.pathname.startsWith("/api/") &&
      response.fromServiceWorker()
    ) {
      mockedFailures.add(`${response.status()} ${response.url()}`);
    } else if (response.status() >= 400) {
      errors.push(`HTTP ${response.status()} ${url.pathname}`);
    }
  });
  try {
    await page.goto(
      `${origin}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story&catalogCheck=1`,
    );
    await page.waitForFunction(
      (story) => document.documentElement.dataset.catalogStory === story,
      id,
      { timeout: 15000 },
    );
    if (
      (await page.locator("html").getAttribute("data-catalog-status")) !==
      "success"
    )
      errors.push(
        "O Storybook registrou falha na renderização, interação ou acessibilidade.",
      );
  } catch (error) {
    errors.push(error.message);
  }
  for (const [message, location] of consoleErrors) {
    if (browserConsoleFailure(message, location, mockedFailures))
      errors.push(message);
  }
  try {
    if (errors.length)
      await page
        .screenshot({
          path: path.join(reportDirectory, `${id}.png`),
          timeout: 2000,
        })
        .catch(() => {});
  } finally {
    await context.close();
  }
  return {
    id,
    title,
    name,
    source: importPath,
    cases,
    width,
    errors: [...new Set(errors)],
  };
}

async function run() {
  const index = JSON.parse(
    await readFile(path.join(root, "index.json"), "utf8"),
  );
  const manifest = JSON.parse(
    await readFile(
      new URL("../.storybook/scenarios.json", import.meta.url),
      "utf8",
    ),
  );
  const stories = validateCatalog(index, manifest);
  if (process.env.STORYBOOK_VITEST_REPORT) {
    const frontend = fileURLToPath(new URL("../", import.meta.url));
    const report = JSON.parse(
      await readFile(
        path.resolve(frontend, process.env.STORYBOOK_VITEST_REPORT),
        "utf8",
      ),
    );
    validateExecution(stories, report, frontend);
  }
  await mkdir(reportDirectory, { recursive: true });
  const browser = await chromium.launch();
  let server;
  try {
    server = await serve();
    const origin = `http://127.0.0.1:${server.address().port}`;
    const results = [];
    for (let start = 0; start < stories.length; start += 4) {
      results.push(
        ...(await Promise.all(
          stories
            .slice(start, start + 4)
            .map((story) => visitStory(browser, origin, story)),
        )),
      );
    }
    await writeFile(
      path.join(reportDirectory, "results.json"),
      JSON.stringify(results, null, 2) + "\n",
    );
    const failed = results.filter(({ errors }) => errors.length);
    for (const { id, errors } of failed)
      console.error(`${id}\n  ${errors.join("\n  ")}`);
    console.log(
      `${results.length - failed.length}/${results.length} stories passaram no catálogo estático.`,
    );
    if (failed.length) process.exitCode = 1;
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await browser.close();
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await run();
