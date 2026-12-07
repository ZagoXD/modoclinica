import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";

const mail = process.env.MODO_MAILPIT_URL ?? "http://localhost:8025";
const demoPassword = "Demo-local-only-2026!";
const testPassword = "Aceite-local-2026-seguro!";
const brazil = "America/Sao_Paulo";

async function captureThemes(page: Page, testInfo: TestInfo, screen: string) {
  const viewport = page.viewportSize();
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await expect
        .poll(() => page.locator("body").evaluate((body) => body.scrollWidth))
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: testInfo.outputPath(`${screen}-${width}-${colorScheme}.png`),
      });
    }
  }
  if (viewport) await page.setViewportSize(viewport);
  await page.emulateMedia({ colorScheme: null, reducedMotion: null });
}

async function totp(secret: string) {
  const remaining = 30_000 - (Date.now() % 30_000);
  if (remaining < 2_000)
    await new Promise((resolve) => setTimeout(resolve, remaining + 100));
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0,
    pending = 0;
  const bytes: number[] = [];
  for (const letter of secret) {
    pending = (pending << 5) | letters.indexOf(letter);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((pending >>> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", Buffer.from(bytes))
    .update(counter)
    .digest();
  const offset = digest[digest.length - 1] & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}

async function signIn(
  page: Page,
  email: string,
  password = demoPassword,
  privileged = false,
) {
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  if (privileged) {
    await expect(
      page.getByRole("heading", { name: "Verificação em duas etapas" }),
    ).toBeVisible();
    const secret = await page.locator("main code").textContent();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    await page.getByLabel("Código de verificação").fill(await totp(secret!));
    await page.getByRole("button", { name: "Verificar" }).click();
    await page.getByRole("button", { name: "Continuar para o painel" }).click();
  }
  await expect(page).toHaveURL(/\/painel$/);
}
async function mailLink(
  request: APIRequestContext,
  email: string,
  page: "aceitar-convite" | "redefinir-senha",
) {
  let link = "";
  await expect
    .poll(
      async () => {
        const results = (await (
          await request.get(mail + "/api/v1/messages")
        ).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
        for (const message of results.messages) {
          if (!message.To.some((to) => to.Address === email)) continue;
          const result = (await (
            await request.get(mail + "/api/v1/message/" + message.ID)
          ).json()) as { Text: string };
          const match = result.Text.match(
            new RegExp("https?://[^\\s]+" + page + "#token=[A-F0-9]{64}"),
          );
          if (match) {
            link = match[0];
            return true;
          }
        }
        return false;
      },
      { timeout: 18000 },
    )
    .toBe(true);
  return link;
}

/** Escolha única: abre o campo com busca e escolhe a opção pelo nome. */
async function choose(
  scope: Page | Locator,
  label: string,
  option: string | { index: number },
) {
  await scope.getByLabel(label, { exact: true }).click();
  const options = scope.getByRole("option");
  await (
    typeof option === "string"
      ? options.filter({ hasText: new RegExp("^" + option + "$") })
      : options.nth(option.index)
  ).click();
}

function futureWeekday(weekday: number, weeks = 1) {
  const now = new Date();
  const date = new Date(now);
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(
    date.getUTCDate() + weeks * 7 + ((weekday + 7 - date.getUTCDay()) % 7),
  );
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: brazil,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

test("aviso de privacidade identifica a operação e oferece o canal oficial", async ({
  page,
}) => {
  await page.goto("/privacidade");
  await expect(
    page.getByRole("heading", { name: "Privacidade no piloto" }),
  ).toBeVisible();
  await expect(page.getByText(/CNPJ 64\.406\.839\/0001-07/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "skyziinxd@gmail.com" }),
  ).toHaveAttribute("href", "mailto:skyziinxd@gmail.com");
});

test("site apresenta planos, recebe interesse e mantém navegação acessível", async ({
  page,
  request,
}, testInfo) => {
  const response = await page.goto("/");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["content-security-policy"]).toContain(
    "script-src 'self' 'nonce-",
  );
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Ir para o conteúdo" }),
  ).toBeFocused();
  await expect(page.getByRole("heading", { name: "Solo" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Clínica", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /checkout|pagar|comprar/i }),
  ).toHaveCount(0);

  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.locator("body").evaluate((body) => body.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }

  await page.getByLabel("Seu nome").fill("Recepção do Piloto");
  await page
    .getByRole("textbox", { name: "Clínica", exact: true })
    .fill("Clínica de Aceite");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("interesse@aceite.example.test");
  await page.getByRole("button", { name: "Enviar interesse" }).click();
  await expect(page.getByText(/Interesse recebido/)).toBeVisible();
  const foreign = await request.post("/api/v1/auth/logout", {
    headers: {
      origin: "https://outside.example.test",
      "X-Odonto-Request": "1",
    },
  });
  expect(foreign.status()).toBe(403);
  for (const area of [
    { path: "/", name: "site", title: "Gestão para clínicas odontológicas" },
    { path: "/login", name: "acesso", title: "Acessar o painel" },
  ]) {
    await page.goto(area.path);
    await expect(
      page.getByRole("heading", { level: 1, name: area.title }),
    ).toBeVisible();
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.screenshot({
          path: testInfo.outputPath(`${area.name}-${width}-${colorScheme}.png`),
        });
      }
    }
  }
  const loginButton = page.getByRole("button", { name: "Entrar", exact: true });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(loginButton).toHaveCSS("transition-property", "transform");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(loginButton).toHaveCSS("transition-duration", "0s");
});

test("recupera senha pelo Mailpit e encerra a sessão anterior", async ({
  page,
  browser,
  request,
}) => {
  const email = "recuperacao@clinica.example.test";
  const previousContext = await browser.newContext();
  const previous = await previousContext.newPage();
  await signIn(previous, email);
  const cookie = (await previousContext.cookies()).find(
    (item) => item.name === "odonto_session",
  );
  expect(cookie?.httpOnly).toBe(true);
  expect(await previous.evaluate(() => localStorage.length)).toBe(0);
  await page.goto("/recuperar-acesso");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText(/Se a conta estiver cadastrada/)).toBeVisible();
  const link = await mailLink(request, email, "redefinir-senha");
  await page.goto(link);
  await page.getByLabel("Senha", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirmar senha").fill(testPassword);
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByText(/Senha definida/)).toBeVisible();
  await previous.reload();
  await expect(previous).toHaveURL(/\/login$/);
  await page.goto(link);
  await page.getByLabel("Senha", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirmar senha").fill(testPassword);
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await signIn(page, email, testPassword);
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await previousContext.close();
});

test("operação convida administrador, clínica cadastra equipe e agenda, suspensão bloqueia escrita", async ({
  page,
  browser,
  request,
}, testInfo) => {
  test.setTimeout(120000);
  await signIn(page, "operacao@odonto.example.test", demoPassword, true);
  await expect(
    page.getByRole("heading", { name: "Clínicas do piloto" }),
  ).toBeVisible();
  const suffix = Date.now().toString(36);
  const email = "admin-" + suffix + "@aceite.example.test";
  const clinic = "Clínica Navegador " + suffix;
  await page.getByRole("button", { name: "Nova clínica" }).click();
  const newClinic = page.getByRole("dialog", { name: "Nova clínica" });
  await newClinic.getByLabel("Nome da nova clínica").fill(clinic);
  await newClinic
    .getByLabel("Identificador da clínica")
    .fill("aceite-" + suffix);
  await choose(newClinic, "Plano da nova clínica", "Solo");
  await newClinic
    .getByLabel("Nome do administrador")
    .fill("Administração de Aceite");
  await newClinic.getByLabel("E-mail do administrador").fill(email);
  await newClinic.getByRole("button", { name: "Adicionar clínica" }).click();
  await expect(newClinic).toHaveCount(0);
  await expect(
    page
      .getByRole("region", { name: "Clínicas do piloto" })
      .getByRole("listitem")
      .getByText(clinic, { exact: true }),
  ).toBeVisible();
  await captureThemes(page, testInfo, "operacao");
  const invite = await mailLink(request, email, "aceitar-convite");
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await admin.goto(invite);
  await admin.getByLabel("Senha", { exact: true }).fill(testPassword);
  await admin.getByLabel("Confirmar senha").fill(testPassword);
  await admin.getByRole("button", { name: "Salvar senha" }).click();
  await expect(admin.getByText(/Senha definida/)).toBeVisible();
  await signIn(admin, email, testPassword, true);

  const pilotClinics = (await (
    await page.request.get("/api/v1/operations/clinics")
  ).json()) as { id: string; name: string }[];
  const clinicId = pilotClinics.find(({ name }) => name === clinic)?.id;
  expect(clinicId).toBeTruthy();
  const hostname = "site-" + suffix + ".example.test";
  const sitePath = "/api/v1/operations/clinics/" + clinicId + "/site";
  const quoteId = randomUUID();
  const writeHeaders = { "X-Odonto-Request": "1" };
  const offer = await page.request.post(sitePath + "/quotes", {
    headers: writeHeaders,
    data: {
      id: quoteId,
      hostname,
      registrar: "Registro sintético",
      periodMonths: 12,
      amountCents: 4200,
      operation: "registration",
    },
  });
  expect(offer.status()).toBe(200);
  await admin.goto("/configuracoes/whatsapp");
  const dedicated = admin.getByRole("region", {
    name: "Linha dedicada",
  });
  const lineOrders = "/api/v1/clinic/whatsapp/line-orders";
  const liveOffer = {
    id: randomUUID(),
    areaCode: "16",
    state: "offered",
    offerVersion: 1,
    quotedNumber: "+551623980421",
    providerMonthlyUsd: 4.25,
    monthlyCents: 425,
    setupCents: 0,
    expiresAt: "2027-12-04T12:00:00Z",
    providerReference: null,
  };
  let lineState = "";
  await admin.route(`**${lineOrders}`, (route) =>
    route.fulfill({
      json: lineState ? [{ ...liveOffer, state: lineState }] : [],
    }),
  );
  await admin.route(`**${lineOrders}/quote`, (route) => {
    expect(route.request().postDataJSON()).toEqual({ areaCode: "16" });
    lineState = "offered";
    return route.fulfill({ json: liveOffer });
  });
  await admin.route(`**${lineOrders}/${liveOffer.id}/regulatory`, (route) =>
    route.fulfill({
      json: { enabled: true, state: "approved", validUntil: null },
    }),
  );
  await admin.route(`**${lineOrders}/${liveOffer.id}/purchase`, (route) => {
    expect(route.request().postDataJSON()).toEqual({ offerVersion: 1 });
    lineState = "provisioned";
    return route.fulfill({ json: { ...liveOffer, state: lineState } });
  });
  await expect(dedicated).toHaveCount(1);
  await dedicated.getByLabel("DDD da linha").fill("16");
  await dedicated
    .getByRole("button", { name: "Consultar cotação na Twilio" })
    .click();
  await expect(
    dedicated.getByText(/Documentação aprovada pela Twilio/),
  ).toBeVisible();
  await dedicated.getByRole("button", { name: "Comprar linha" }).click();
  await expect(dedicated.getByText(/Linha contratada/)).toBeVisible();
  await expect(
    dedicated.getByRole("button", { name: "Aceitar cotação da linha" }),
  ).toHaveCount(0);

  await admin.goto("/configuracoes/site");
  const quotes = admin.getByRole("region", { name: "Cotações de domínio" });
  await expect(quotes.getByRole("heading", { name: hostname })).toBeVisible();
  await expect(quotes.getByText(/42,00 avulso/)).toBeVisible();
  await quotes.getByRole("button", { name: "Aceitar versão 1" }).click();
  await expect(quotes.getByText(/Aceite registrado/)).toBeVisible();
  const settlement = await page.request.post(
    sitePath + "/quotes/" + quoteId + "/settlement",
    {
      headers: writeHeaders,
      data: { amountCents: 4200, reference: "navegador-" + quoteId },
    },
  );
  expect(settlement.status()).toBe(200);
  const bind = await page.request.put(sitePath, {
    headers: writeHeaders,
    data: { hostname, verified: false },
  });
  expect(bind.status()).toBe(200);
  await admin.reload();
  await expect(quotes.getByText(/Valor conciliado/)).toBeVisible();
  const site = admin.getByRole("region", { name: "Site da clínica" });
  await expect(site.getByText(/Aguardando verificação/)).toBeVisible();
  await site.getByLabel("Nome público").fill("Site de Aceite");
  await site
    .getByRole("textbox", { name: "Apresentação", exact: true })
    .fill("Atendimento publicado somente após a verificação.");
  await site.getByRole("button", { name: "Salvar rascunho" }).click();
  await site.getByText("Prévia do rascunho salvo").click();
  await expect(
    site.getByRole("heading", { name: "Site de Aceite" }),
  ).toBeVisible();
  await expect(site.getByRole("button", { name: "Publicar site" })).toHaveCount(
    0,
  );
  const publicHost = "clinica-a.example.test";
  const verified = await page.request.put(sitePath, {
    headers: writeHeaders,
    data: { hostname: publicHost, verified: true },
  });
  expect(verified.status()).toBe(200);
  await admin.reload();
  await site.getByRole("button", { name: "Publicar site" }).click();
  await expect(site.getByText("Site publicado")).toBeVisible();
  const publicHeaders = { host: publicHost };
  const publicHome = await request.get("/", { headers: publicHeaders });
  expect(publicHome.status()).toBe(200);
  expect(publicHome.headers()["x-robots-tag"]).toBe("noindex");
  expect(await publicHome.text()).toContain(
    'rel="canonical" href="https://' + publicHost + '/"',
  );
  expect(await publicHome.text()).toContain(
    'name="robots" content="noindex, nofollow"',
  );
  const robots = await request.get("/robots.txt", { headers: publicHeaders });
  expect(await robots.text()).toContain("Allow: /$");
  expect(await robots.text()).not.toContain("Sitemap:");
  expect(
    (await request.get("/sitemap.xml", { headers: publicHeaders })).status(),
  ).toBe(404);

  const exits = admin.getByRole("region", {
    name: "Transferência e encerramento do domínio",
  });
  await exits.getByLabel("Tipo de pedido").selectOption("closure");
  await exits
    .getByRole("button", { name: "Pausar site e solicitar saída" })
    .click();
  await expect(exits.getByText(/Aguardando operação/)).toBeVisible();
  expect((await request.get("/", { headers: publicHeaders })).status()).toBe(
    404,
  );
  const history = await page.request.get(sitePath + "/exits");
  expect(history.status()).toBe(200);
  const [exit] = (await history.json()) as { id: string }[];
  const completed = await page.request.post(
    sitePath + "/exits/" + exit.id + "/complete",
    {
      headers: writeHeaders,
      data: { registrarReference: "navegador-" + exit.id },
    },
  );
  expect(completed.status()).toBe(200);
  await admin.reload();
  await expect(exits.getByText(/Encerramento de .* · Concluído/)).toBeVisible();
  await expect(site.getByText(/precisa vincular um domínio/)).toBeVisible();
  await expect(site.getByLabel("Nome público")).toHaveValue("Site de Aceite");

  await admin.getByRole("link", { name: "Configurações" }).click();
  await admin.getByRole("link", { name: /^Unidades/ }).click();
  await admin.getByRole("button", { name: "Adicionar unidade" }).click();
  const newUnit = admin.getByRole("dialog", { name: "Adicionar unidade" });
  await newUnit.getByLabel("Código da unidade").fill("CENTRO");
  await newUnit.getByLabel("Nome da unidade").fill("Unidade Centro");
  await newUnit
    .getByLabel("Endereço", { exact: true })
    .fill("Rua de Aceite 10");
  await newUnit.getByLabel("Cidade", { exact: true }).fill("São Paulo");
  await newUnit.getByLabel("UF", { exact: true }).fill("SP");
  await newUnit.getByRole("button", { name: "Adicionar unidade" }).click();
  await expect(admin).toHaveURL(/\/configuracoes\/unidades\/[0-9a-f-]{36}$/);
  const unitPage = admin.url();
  await admin.getByRole("button", { name: "Editar funcionamento" }).click();
  const opening = admin.getByRole("dialog", {
    name: "Funcionamento de Unidade Centro",
  });
  await opening.getByRole("checkbox", { name: "Segunda" }).check();
  await opening.getByLabel("Início na segunda").fill("08:00");
  await opening.getByLabel("Fim na segunda").fill("17:00");
  await opening.getByRole("button", { name: "Salvar funcionamento" }).click();
  await expect(opening).toHaveCount(0);
  await expect(
    admin
      .getByRole("list", { name: "Funcionamento semanal" })
      .getByRole("listitem", { name: "Segunda, 08:00 às 17:00" }),
  ).toBeVisible();
  await captureThemes(admin, testInfo, "clinica");

  await admin.getByRole("link", { name: "Equipe", exact: true }).click();
  await admin.getByRole("button", { name: "Adicionar dentista" }).click();
  const newDentist = admin.getByRole("dialog", { name: "Adicionar dentista" });
  await newDentist.getByLabel("Nome do dentista").fill("Dentista sem Login");
  await newDentist.getByLabel("Número do CRO").fill("912345");
  await newDentist.getByLabel("UF do CRO").fill("SP");
  await newDentist.getByRole("button", { name: "Adicionar dentista" }).click();
  await expect(
    admin.getByRole("heading", {
      name: "Unidades e expediente de Dentista sem Login",
    }),
  ).toBeVisible();
  await choose(admin, "Unidade do dentista", "Unidade Centro");
  await admin.getByRole("button", { name: "Vincular unidade" }).click();
  await expect(
    admin.getByRole("link", { name: "Editar na unidade" }),
  ).toBeVisible();
  await choose(admin, "Situação do dentista", "Ativo");
  await admin
    .getByRole("button", { name: "Salvar dentista", exact: true })
    .click();
  const dentistRow = admin.getByRole("listitem").filter({
    has: admin.getByRole("button", { name: "Dentista sem Login", exact: true }),
  });
  await expect(dentistRow.getByText("Ativo", { exact: true })).toBeVisible();
  await captureThemes(admin, testInfo, "equipe");

  // O expediente do dentista é definido na unidade, dentro do funcionamento.
  await admin.getByRole("link", { name: "Editar na unidade" }).click();
  await expect(admin).toHaveURL(unitPage);
  await admin
    .getByRole("button", { name: "Editar expediente de Dentista sem Login" })
    .click();
  const dentistWeek = admin.getByRole("dialog", {
    name: "Expediente de Dentista sem Login",
  });
  await dentistWeek.getByRole("checkbox", { name: "Segunda" }).check();
  await dentistWeek.getByLabel("Início na segunda").fill("08:00");
  await dentistWeek.getByLabel("Fim na segunda").fill("17:00");
  await dentistWeek.getByRole("button", { name: "Salvar expediente" }).click();
  await expect(dentistWeek).toHaveCount(0);
  await expect(
    admin
      .getByRole("row", { name: /Dentista sem Login/ })
      .getByText("08:00–17:00"),
  ).toBeVisible();

  await admin.getByRole("link", { name: "Catálogo" }).click();
  const procedures = admin.getByRole("region", {
    name: "Procedimentos",
    exact: true,
  });
  await procedures
    .getByRole("button", { name: "Adicionar procedimento" })
    .click();
  const newProcedure = admin.getByRole("dialog", {
    name: "Adicionar procedimento",
  });
  await newProcedure
    .getByLabel("Nome", { exact: true })
    .fill("Consulta de Aceite");
  await newProcedure.getByLabel("Código", { exact: true }).fill("AC-1");
  await newProcedure.getByLabel("Preço-base (R$)").fill("150");
  await newProcedure
    .getByRole("button", { name: "Adicionar procedimento" })
    .click();
  await expect(
    procedures.getByRole("button", { name: "Consulta de Aceite" }),
  ).toBeVisible();
  await captureThemes(admin, testInfo, "catalogo");

  await admin.getByRole("link", { name: "Pacientes" }).click();
  await admin.getByRole("button", { name: "Adicionar paciente" }).click();
  const newPatient = admin.getByRole("dialog", { name: "Novo paciente" });
  await choose(newPatient, "Dentista do paciente", "Dentista sem Login");
  await newPatient.getByLabel("Nome do paciente").fill("Paciente Navegador");
  await newPatient.getByLabel("Telefone do paciente").fill("11999998888");
  await choose(newPatient, "Situação do paciente", "Ativo");
  await newPatient.getByRole("button", { name: "Adicionar paciente" }).click();
  await expect(admin.getByText("Paciente salvo.")).toBeVisible();

  await admin.getByRole("link", { name: "Agenda", exact: true }).click();
  const day = futureWeekday(1);
  await admin.getByLabel("Dia da agenda").fill(day);
  await admin.getByRole("button", { name: "Nova consulta" }).click();
  const booking = admin.getByRole("dialog", { name: "Nova consulta" });
  await choose(booking, "Dentista da consulta", "Dentista sem Login");
  await choose(booking, "Paciente da consulta", "Paciente Navegador");
  await choose(booking, "Unidade da consulta", "Unidade Centro");
  await choose(booking, "Procedimento da consulta", "Consulta de Aceite");
  await choose(booking, "Modalidade", "Particular");
  await booking
    .getByRole("button", { name: "Consultar horários e preço" })
    .click();
  await expect(booking.getByText(/150,00/)).toBeVisible();
  await choose(booking, "Horário disponível", { index: 1 });
  await booking.getByRole("button", { name: "Reservar consulta" }).click();
  await expect(
    admin.getByRole("heading", { name: "Consulta de Paciente Navegador" }),
  ).toBeVisible();
  await admin.getByRole("button", { name: "Editar ou remarcar" }).click();
  const detail = admin.getByRole("region", {
    name: "Consulta de Paciente Navegador",
  });
  await detail
    .getByRole("button", { name: "Consultar horários e preço" })
    .click();
  await choose(detail, "Horário disponível", { index: 1 });
  await detail.getByRole("button", { name: "Confirmar alteração" }).click();
  await expect(detail.getByText("Dados anteriores e novos")).toHaveCount(2);
  await choose(detail, "Ação da consulta", "Confirmar");
  await detail.getByRole("button", { name: "Aplicar ação" }).click();
  await expect(detail.getByText("Confirmada", { exact: true })).toBeVisible();
  await captureThemes(admin, testInfo, "agenda");

  await admin.getByRole("link", { name: "Visão geral", exact: true }).click();
  const notifications = admin.getByRole("region", { name: "Notificações" });
  // Cada aviso mostra o tipo em destaque e a data logo abaixo.
  for (const kind of ["Consulta confirmada", "Consulta agendada"])
    await expect(
      notifications.getByRole("listitem").filter({
        has: admin.getByText(kind, { exact: true }),
      }),
    ).toContainText(/\d{2}\/\d{2}/);

  await admin.getByRole("link", { name: "Acessos", exact: true }).click();
  await expect(
    admin.getByRole("region", { name: "Acessos da clínica" }),
  ).toBeVisible();
  await captureThemes(admin, testInfo, "acessos");
  await admin.getByRole("link", { name: "Privacidade", exact: true }).click();
  await admin.getByLabel("Nome ou CPF do titular").fill("Paciente Navegador");
  await admin
    .getByRole("button", { name: "Buscar cadastros do titular" })
    .click();
  await choose(admin, "Tipo de pedido", "Acesso aos dados");
  await admin.getByLabel("Cadastros do titular").selectOption({ index: 0 });
  await admin.getByRole("button", { name: "Abrir protocolo" }).click();
  await admin.getByLabel("Identidade ou representação conferida").check();
  await admin.getByRole("button", { name: "Verificar identidade" }).click();
  await admin.getByRole("button", { name: "Preparar exportação" }).click();
  const download = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "Baixar exportação" }).click();
  expect((await download).suggestedFilename()).toMatch(/^exportacao-.*\.json$/);
  await expect(
    admin.getByRole("button", { name: "Baixar exportação" }),
  ).toHaveCount(0);
  await admin
    .getByLabel("Desfecho")
    .fill("Exportação conferida em ambiente sintético.");
  await admin.getByRole("button", { name: "Encerrar protocolo" }).click();
  await expect(
    admin.getByText("Exportação conferida em ambiente sintético."),
  ).toBeVisible();
  await captureThemes(admin, testInfo, "privacidade");

  await choose(page, "Clínica da simulação", clinic);
  await page
    .getByLabel("Em atraso desde (vazio para regularizar)")
    .fill("2020-01-01");
  await page.getByRole("button", { name: "Aplicar simulação" }).click();
  const simulation = page.getByRole("region", { name: "Simular cobrança" });
  await expect(simulation.getByText("Operação concluída.")).toBeVisible();
  await admin.goto("/agenda");
  await expect(admin.getByText(/Clínica suspensa/)).toBeVisible();
  await expect(
    admin.getByRole("heading", { name: "Nova consulta" }),
  ).toHaveCount(0);
  await adminContext.close();
});

test("dentistas da mesma clínica têm listas distintas e navegação restrita", async ({
  page,
}) => {
  await signIn(page, "dentista1@clinica.example.test");
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Paciente de Demonstração 1" }),
  ).toBeVisible();
  await expect(page.getByText("Paciente de Demonstração 2")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Adicionar paciente" }),
  ).toHaveCount(0);
  await page.goto("/operacao");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "outro perfil",
  );
});

test("link vencido é rejeitado e e-mail desconhecido tem resposta neutra", async ({
  page,
  request,
}) => {
  const email = "recepcao@consultorio.example.test";
  await page.goto("/recuperar-acesso");
  await page.getByLabel("E-mail").fill("desconhecido@aceite.example.test");
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText(/Se a conta estiver cadastrada/)).toBeVisible();
  await page.goto("/recuperar-acesso");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  const link = await mailLink(request, email, "redefinir-senha");
  const result = execFileSync(
    "docker",
    [
      "compose",
      "-p",
      process.env.MODO_TEST_PROJECT ?? "odonto-dotnet",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "odonto_local",
      "-d",
      "odonto_v1",
      "-c",
      "UPDATE odonto.account_links SET expires_at=created_at-interval '1 second' WHERE purpose='reset' AND user_id=(SELECT id FROM odonto.users WHERE email='recepcao@consultorio.example.test')",
    ],
    {
      cwd: resolve(__dirname, "../.."),
      encoding: "utf8",
    },
  );
  expect(result).toContain("UPDATE 1");
  await page.goto(link);
  await page.getByLabel("Senha", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirmar senha").fill(testPassword);
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
});
