import { expect, test } from "@playwright/test";

const patientArea = "/cadastros";
const loginHeader = { "X-Odonto-Request": "1" };
const password = "Demo-local-only-2026!";

for (const area of [
  "painel",
  "agenda",
  "cadastros",
  "equipe",
  "catalogo",
  "configuracoes",
  "acessos",
  "governanca",
  "operacao",
  "conta",
]) {
  test(`UI-02 redireciona visitante de /${area} para o login`, async ({
    page,
  }) => {
    await page.goto("/" + area);
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("button", { name: "Entrar", exact: true }),
    ).toBeVisible();
  });
}

for (const width of [360, 768, 1440]) {
  for (const profile of [
    {
      role: "recepção",
      email: "recepcao@clinica.example.test",
      canRegister: true,
      restricted: "/acessos",
    },
    {
      role: "dentista",
      email: "dentista1@clinica.example.test",
      canRegister: false,
      restricted: "/equipe",
    },
  ]) {
    test(`UI-05 preserva navegação e escopo de ${profile.role} a ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 850 });
      const login = await page.request.post("/api/v1/auth/login", {
        data: { email: profile.email, password },
        headers: loginHeader,
      });
      expect(login.status()).toBe(204);
      await page.goto(patientArea);
      const menu = page.getByRole("button", { name: "Menu do painel" });
      if (width === 360) {
        await menu.focus();
        await page.keyboard.press("Enter");
        await expect(
          page.getByRole("dialog", { name: "Menu do painel" }),
        ).toBeVisible();
      }
      const nav = page.getByRole("navigation", { name: "Painel" });
      await expect(
        nav.getByRole("link", { name: "Pacientes" }),
      ).toHaveAttribute("aria-current", "page");
      if (width === 360) {
        await page.keyboard.press("Escape");
        await expect(
          page.getByRole("dialog", { name: "Menu do painel" }),
        ).toHaveCount(0);
        await expect(menu).toBeFocused();
      }
      await expect(
        page.getByRole("heading", { name: "Pacientes", level: 1 }),
      ).toBeVisible();
      const record = page.getByRole("button", {
        name: /Paciente de Demonstração 1/,
      });
      await expect(record).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Adicionar paciente" }),
      ).toHaveCount(profile.canRegister ? 1 : 0);
      await expect
        .poll(() => page.locator("body").evaluate((body) => body.scrollWidth))
        .toBeLessThanOrEqual(width);
      await record.click();
      await expect(
        page.getByRole("tablist", { name: "Ficha do paciente" }),
      ).toBeVisible();
      await expect(page.getByRole("tab", { name: "Dados" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(
        page.getByRole("tab", { name: "Notas internas" }),
      ).toHaveCount(profile.canRegister ? 0 : 1);
      if (profile.canRegister && width !== 768) {
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
          await page.screenshot({
            path: testInfo.outputPath(`pacientes-${width}-${colorScheme}.png`),
          });
        }
        await page.goto("/painel");
        await expect(
          page.getByRole("heading", { level: 1, name: "Visão geral" }),
        ).toBeVisible();
        await expect(
          page.getByRole("region", { name: "Consultas de hoje" }),
        ).toBeVisible();
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
          await page.screenshot({
            path: testInfo.outputPath(`painel-${width}-${colorScheme}.png`),
          });
        }
        await page.emulateMedia({ colorScheme: null, reducedMotion: null });
      }
      await page.goto(profile.restricted);
      await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "outro perfil",
      );
    });
  }
}

test("UI-03 recupera a tela após falha temporária ao ler a sessão", async ({
  page,
}) => {
  const login = await page.request.post("/api/v1/auth/login", {
    data: { email: "recepcao@consultorio.example.test", password },
    headers: loginHeader,
  });
  expect(login.status()).toBe(204);
  let release = () => {};
  const proceed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/v1/auth/me",
    async (route) => {
      await proceed;
      await route.fulfill({
        status: 502,
        json: { title: "Serviço indisponível" },
      });
    },
    { times: 1 },
  );
  await page.goto("/painel");
  try {
    // A espera mostra o esqueleto da página, anunciado pelo nome do status.
    await expect(
      page.getByRole("status", { name: "Carregando…" }),
    ).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Serviço indisponível",
  );
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(
    page.getByRole("heading", { name: "Visão geral" }),
  ).toBeVisible();
  await expect(
    page.getByRole("banner").getByText("Consultório Demo", { exact: true }),
  ).toBeVisible();
});

test("UI-01 preserva o formulário após falha e permite reenviar pelo teclado", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 850 });
  await page.route(
    "**/api/v1/interests",
    (route) =>
      route.fulfill({ status: 503, json: { title: "Tente enviar novamente" } }),
    { times: 1 },
  );
  await page.goto("/#interesse");
  const name = "Equipe odontológica de teste com nome longo";
  const email = "formulario-reenvio@aceite.example.test";
  await page.getByLabel("Seu nome").fill(name);
  await page
    .getByRole("textbox", { name: "Clínica", exact: true })
    .fill("Clínica longa para celular");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  const submit = page.getByRole("button", { name: "Enviar interesse" });
  await submit.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Tente enviar novamente",
  );
  await expect(page.getByLabel("Seu nome")).toHaveValue(name);
  await expect(page.getByLabel("E-mail", { exact: true })).toHaveValue(email);
  await expect(submit).toBeEnabled();
  await submit.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Interesse recebido/)).toBeVisible();
  await expect(page.getByLabel("Seu nome")).toHaveValue("");
});

test("UI-02 encerra a navegação de uma tela aberta após revogação da sessão", async ({
  page,
}) => {
  const result = await page.request.post("/api/v1/auth/login", {
    data: { email: "recepcao@consultorio.example.test", password },
    headers: loginHeader,
  });
  expect(result.status()).toBe(204);
  await page.goto("/painel");
  await expect(
    page.getByRole("heading", { name: "Visão geral" }),
  ).toBeVisible();
  expect(
    (
      await page.request.post("/api/v1/auth/logout", { headers: loginHeader })
    ).status(),
  ).toBe(204);
  await page.getByRole("button", { name: "Renovar sessão" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
