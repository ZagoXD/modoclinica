import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Login } from "./login";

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
  title: "Módulos/Acesso/Login",
  component: Login,
  parameters: { nextjs: { appDirectory: true }, a11y },
});
const challenge = {
  challenge: "desafio-sintetico",
  enrollment: true,
  secret: "CHAVE-QA",
  uri: "otpauth://totp/ModoClinica?secret=CHAVEQA",
};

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

async function submitCredentials(canvas: ReturnType<typeof within>) {
  await userEvent.type(
    canvas.getByLabelText("E-mail"),
    "recepcao@example.test",
  );
  await userEvent.type(
    canvas.getByLabelText("Senha", { exact: true }),
    "senha-sintetica!",
  );
  await userEvent.click(
    canvas.getByRole("button", { name: "Entrar", exact: true }),
  );
}

/** Espera a etapa seguinte aparecer e terminar de entrar. */
async function stepWith(
  canvas: ReturnType<typeof within>,
  text: string | RegExp,
) {
  const element = await canvas.findByText(text);
  await settle();
  await shown(element);
}

export const Recepcao = meta.story({
  name: "ID-07 sessão sem segundo fator",
  beforeEach: ({ msw }) => {
    getRouter().replace.mockClear();
    msw.use(
      http.post("/api/v1/auth/login", async ({ request }) => {
        await expect(await request.json()).toEqual({
          email: "recepcao@example.test",
          password: "senha-sintetica!",
        });
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await submitCredentials(canvas);
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith("/painel"),
    );
    await settle();
  },
});

export const Enrolamento = meta.story({
  name: "ID-01 cadastro de MFA e códigos de recuperação",
  beforeEach: ({ msw }) => {
    getRouter().replace.mockClear();
    msw.use(
      http.post("/api/v1/auth/login", () =>
        HttpResponse.json(challenge, { status: 202 }),
      ),
      http.post("/api/v1/auth/mfa/verify", async ({ request }) => {
        await expect(await request.json()).toEqual({
          challenge: challenge.challenge,
          code: "123456",
        });
        return HttpResponse.json({ recoveryCodes: ["CODIGO-QA"] });
      }),
    );
  },
  play: async ({ canvas }) => {
    await submitCredentials(canvas);
    await stepWith(canvas, "CHAVE-QA");
    await expect(
      canvas.getByRole("link", { name: "Abrir aplicativo autenticador" }),
    ).toHaveAttribute("href", challenge.uri);
    await userEvent.type(
      canvas.getByLabelText("Código de verificação"),
      "123456",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Verificar" }));
    await stepWith(canvas, "CODIGO-QA");
    await userEvent.click(
      canvas.getByRole("button", { name: "Continuar para o painel" }),
    );
    await expect(getRouter().replace).toHaveBeenCalledWith("/painel");
    await settle();
  },
});

export const MfaCadastrado = meta.story({
  name: "ID-01 retorna ao login e verifica MFA cadastrado",
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    getRouter().replace.mockClear();
    let first = true;
    msw.use(
      http.post("/api/v1/auth/login", () => {
        const answer = first
          ? { ...challenge, uri: null }
          : { ...challenge, enrollment: false, secret: null, uri: null };
        first = false;
        return HttpResponse.json(answer, { status: 202 });
      }),
      http.post("/api/v1/auth/mfa/verify", () =>
        HttpResponse.json({ recoveryCodes: [] }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await submitCredentials(canvas);
    await stepWith(canvas, "CHAVE-QA");
    await expect(
      canvas.queryByRole("link", { name: "Abrir aplicativo autenticador" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Voltar ao login" }),
    );
    await submitCredentials(canvas);
    await stepWith(canvas, /Informe o código do aplicativo/);
    await userEvent.type(
      canvas.getByLabelText("Código de verificação"),
      "123456",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Verificar" }));
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith("/painel"),
    );
    await settle();
  },
});

export const CredenciaisInvalidas = meta.story({
  name: "ID-07 rejeita credenciais com mensagem neutra",
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/login", () =>
        HttpResponse.json(
          { title: "Não foi possível entrar com esses dados." },
          { status: 401 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await submitCredentials(canvas);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não foi possível entrar com esses dados.",
    );
    await settle();
  },
});

export const ManterConectado = meta.story({
  beforeEach: ({ msw }) => {
    getRouter().replace.mockClear();
    msw.use(
      http.post("/api/v1/auth/login", async ({ request }) => {
        await expect(await request.json()).toMatchObject({ remember: true });
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const remember = canvas.getByRole("checkbox", { name: "Manter conectado" });
    await expect(remember).not.toBeChecked();
    await userEvent.click(remember);
    await submitCredentials(canvas);
    await waitFor(() =>
      expect(getRouter().replace).toHaveBeenCalledWith("/painel"),
    );
    await settle();
  },
});
