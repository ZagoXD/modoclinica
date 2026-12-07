import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { AccountLink } from "./account-link";

/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

/**
 * O axe toma o fundo da página como fundo do palco fixo (`position: sticky`) e
 * acusa contraste falso no texto branco sobre a ameixa. Só o texto do palco
 * sai da regra de contraste; o restante da tela continua verificado.
 */
const a11y = {
  config: {
    rules: [{ id: "color-contrast", selector: "*:not(.stage-copy *)" }],
  },
};
const meta = preview.meta({
  title: "Módulos/Acesso/Links",
  component: AccountLink,
  parameters: { a11y },
});
const password = "senha-qa-local!";

/**
 * Espera as entradas animadas da tela de acesso terminarem: os textos chegam
 * transparentes e só depois ficam visíveis e com o contraste final. Os laços
 * contínuos e a barra de progresso do palco ficam de fora.
 */
async function settle() {
  const entering = document.getAnimations().filter((animation) => {
    const end = animation.effect?.getComputedTiming().endTime;
    return typeof end === "number" && end < 5000;
  });
  await Promise.all(
    entering.map((animation) => animation.finished.catch(() => undefined)),
  );
}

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
    await shown(await canvas.findByText(/Se a conta estiver cadastrada/));
    await settle();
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
      await shown(
        await canvas.findByText("Senha definida. Você já pode entrar."),
      );
      await expect(new URL(window.location.href).hash).toBe("");
      window.location.hash = "token=outro-convite-qa";
      await shown(await canvas.findByRole("button", { name: "Salvar senha" }));
      await settle();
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
    await settle();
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
    await settle();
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
      await settle();
    } finally {
      window.history.replaceState(null, "", previous);
    }
  },
});
