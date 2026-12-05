import { expect, test } from "@playwright/test";

test("FEV-06 site renderiza metadados e mantém o ambiente local fora do índice", async ({
  page,
  request,
}) => {
  const response = await request.get("/");
  const html = await response.text();
  expect(html).toMatch(/<h1[^>]*>Gestão para clínicas/);
  expect(html).toContain('name="description"');
  await page.goto("/");
  await expect(page).toHaveTitle(
    /Gestão para clínicas odontológicas.*Modo Clínica/,
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const heroAction = page.getByRole("link", {
    name: "Tenho interesse",
    exact: true,
  });
  await expect(heroAction).toHaveCSS("display", "inline-flex");
  await expect(heroAction).toHaveCSS("text-decoration-line", "none");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  expect(await (await request.get("/robots.txt")).text()).toContain(
    "Disallow: /",
  );
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<urlset");
  expect(sitemap).not.toContain("<loc>");
  for (const [path, title] of [
    ["/privacidade", /Privacidade/],
    ["/termos", /Termos/],
    ["/login", /Modo Clínica/],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, nofollow",
    );
  }
});

test("FEV-03 e FEV-04 painel e agenda funcionam nos dois temas e três larguras", async ({
  page,
}) => {
  const login = await page.request.post("/api/v1/auth/login", {
    headers: { "X-Odonto-Request": "1" },
    data: {
      email: "recepcao@clinica.example.test",
      password: "Demo-local-only-2026!",
    },
  });
  expect(login.status()).toBe(204);
  for (const [width, colorScheme] of [
    [360, "light"],
    [768, "dark"],
    [1440, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/painel");
    await expect(
      page.getByRole("link", { name: "Abrir agenda" }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, nofollow",
    );
    expect(
      await page.locator("body").evaluate((body) => body.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByRole("link", { name: "Abrir agenda" }).click();
    const week = page.getByRole("group", { name: "Dias da semana" });
    await expect(week.getByRole("button")).toHaveCount(7);
    const date = page.getByLabel("Dia da agenda");
    const today = await date.inputValue();
    const following = new Date(today + "T00:00:00Z");
    following.setUTCDate(following.getUTCDate() + 7);
    await page.getByRole("button", { name: "Próxima semana" }).click();
    await expect(date).toHaveValue(following.toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Hoje", exact: true }).click();
    await expect(date).toHaveValue(today);
    await expect(week.getByRole("button", { pressed: true })).toHaveAttribute(
      "aria-current",
      "date",
    );
    expect(
      await page.locator("body").evaluate((body) => body.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
