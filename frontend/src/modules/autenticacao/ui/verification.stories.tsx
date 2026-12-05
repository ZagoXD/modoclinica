import { http, HttpResponse } from "msw";
import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Verification } from "./verification";

const meta = preview.meta({
  title: "Componentes de domínio/Acesso/Verificação em duas etapas",
  component: Verification,
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/mfa/verify", async ({ request }) => {
        const input = (await request.json()) as {
          code: string;
          challenge: string;
        };
        if (input.code !== "123456") {
          return HttpResponse.json(
            { title: "Código de verificação inválido." },
            { status: 401 },
          );
        }
        return HttpResponse.json({ recoveryCodes: [] });
      }),
    );
  },
});

export const ConfigurarAutenticador = meta.story({
  args: {
    challenge: {
      challenge: "desafio-qa",
      enrollment: true,
      secret: "CHAVE-SINTETICA",
      uri: null,
    },
    onBack: fn(),
    onVerified: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("CHAVE-SINTETICA")).toBeVisible();
    await expect(
      canvas.getByRole("textbox", { name: "Código de verificação" }),
    ).toBeRequired();
  },
});
export const AutenticadorConfigurado = meta.story({
  args: {
    challenge: {
      challenge: "desafio-qa",
      enrollment: false,
      secret: null,
      uri: null,
    },
    onBack: fn(),
    onVerified: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/um código de recuperação/)).toBeVisible();
  },
});

export const CorrigirCodigo = meta.story({
  name: "Código inválido simulado e nova tentativa",
  args: {
    challenge: {
      challenge: "desafio-qa",
      enrollment: false,
      secret: null,
      uri: null,
    },
    onBack: fn(),
    onVerified: fn(),
  },
  play: async ({ args, canvas }) => {
    const input = canvas.getByLabelText("Código de verificação");
    const submit = canvas.getByRole("button", { name: "Verificar" });
    await userEvent.click(submit);
    await expect(args.onVerified).not.toHaveBeenCalled();
    await userEvent.type(input, "111111");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Código de verificação inválido.",
    );
    await userEvent.clear(input);
    await userEvent.type(input, "123456");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(args.onVerified).toHaveBeenCalledWith([]);
  },
});
