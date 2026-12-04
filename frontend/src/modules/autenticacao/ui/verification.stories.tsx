import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Verification } from "./verification";

const meta = preview.meta({
  title: "Componentes de domínio/Acesso/Verificação em duas etapas",
  component: Verification,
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
