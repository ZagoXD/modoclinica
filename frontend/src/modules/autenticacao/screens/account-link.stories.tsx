import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { AccountLink } from "./account-link";

const meta = preview.meta({
  title: "Módulos/Acesso/Links",
  component: AccountLink,
});
const password = "senha-qa-local!";

async function submitPassword(canvas: ReturnType<typeof within>) {
  await userEvent.type(
    canvas.getByLabelText("Senha", { exact: true }),
    password,
  );
  await userEvent.type(canvas.getByLabelText("Confirmar senha"), password);
  await userEvent.click(canvas.getByRole("button", { name: "Salvar senha" }));
}

export const Recuperar = meta.story({
  name: "ID-11 resposta neutra de recuperação",
  args: { purpose: "recovery" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/recover", async ({ request }) => {
        await expect(await request.json()).toEqual({
          email: "teste@example.test",
        });
        return new HttpResponse(null, { status: 202 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText("E-mail"), "teste@example.test");
    await userEvent.click(canvas.getByRole("button", { name: "Enviar link" }));
    await expect(
      await canvas.findByText(/Se a conta estiver cadastrada/),
    ).toBeVisible();
  },
});

export const Convite = meta.story({
  name: "ID-13 convite usa fragmento, limpa a URL e aceita reabrir o formulário",
  args: { purpose: "invite" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/accept-invite", async ({ request }) => {
        await expect(await request.json()).toEqual({
          token: "convite-qa",
          password,
          confirmation: password,
        });
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const previous = window.location.href;
    const url = new URL(previous);
    url.hash = "token=convite-qa";
    window.history.replaceState(null, "", url);
    try {
      await submitPassword(canvas);
      await expect(
        await canvas.findByText("Senha definida. Você já pode entrar."),
      ).toBeVisible();
      await expect(new URL(window.location.href).hash).toBe("");
      window.location.hash = "token=outro-convite-qa";
      await expect(
        await canvas.findByRole("button", { name: "Salvar senha" }),
      ).toBeVisible();
    } finally {
      window.history.replaceState(null, "", previous);
    }
  },
});

export const SemToken = meta.story({
  name: "ID-12 informa que o link precisa ser aberto pelo e-mail",
  args: { purpose: "reset" },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  play: async ({ canvas }) => {
    await submitPassword(canvas);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Abra o link recebido por e-mail.",
    );
    await expect(
      canvas.getByRole("link", { name: "Voltar ao login" }),
    ).toHaveAttribute("href", "/login");
  },
});

export const LinkExpiradoSimulado = meta.story({
  args: { purpose: "reset" },
  beforeEach: ({ msw }) => {
    if (typeof window !== "undefined") {
      const previous = window.location.href;
      const url = new URL(previous);
      url.searchParams.set("token", "link-expirado-qa");
      window.history.replaceState(null, "", url);
      msw.use(
        http.post("/api/v1/auth/reset", async ({ request }) => {
          await expect(await request.json()).toMatchObject({
            token: "link-expirado-qa",
          });
          return HttpResponse.json(
            { title: "Link inválido ou expirado." },
            { status: 400 },
          );
        }),
      );
      return () => window.history.replaceState(null, "", previous);
    }
  },
  play: async ({ canvas }) => {
    await submitPassword(canvas);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Link inválido ou expirado.",
    );
    await expect(
      canvas.queryByText("Senha definida. Você já pode entrar."),
    ).toBeNull();
    await expect(
      canvas.getByRole("link", { name: "Voltar ao login" }),
    ).toHaveAttribute("href", "/login");
  },
});

export const SenhasDiferentes = meta.story({
  args: { purpose: "invite" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/accept-invite", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          token: "a".repeat(64),
          password,
          confirmation: "senha-divergente-qa",
        });
        return HttpResponse.json(
          {
            code: "invalid_password",
            title: "Informe e confirme uma senha de 12 a 128 caracteres.",
          },
          { status: 400 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    const previous = window.location.href;
    const url = new URL(previous);
    url.searchParams.set("token", "a".repeat(64));
    window.history.replaceState(null, "", url);
    try {
      await userEvent.type(
        canvas.getByLabelText("Senha", { exact: true }),
        password,
      );
      await userEvent.type(
        canvas.getByLabelText("Confirmar senha"),
        "senha-divergente-qa",
      );
      await userEvent.click(
        canvas.getByRole("button", { name: "Salvar senha" }),
      );
      await expect(await canvas.findByRole("alert")).toHaveTextContent(
        "Informe e confirme uma senha de 12 a 128 caracteres.",
      );
      await expect(
        canvas.queryByText("Senha definida. Você já pode entrar."),
      ).toBeNull();
    } finally {
      window.history.replaceState(null, "", previous);
    }
  },
});
