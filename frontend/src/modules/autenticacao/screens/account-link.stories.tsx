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
  name: "ID-13 convite troca senha e remove o token da URL",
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
    url.searchParams.set("token", "convite-qa");
    window.history.replaceState(null, "", url);
    try {
      await submitPassword(canvas);
      await expect(
        await canvas.findByText("Senha definida. Você já pode entrar."),
      ).toBeVisible();
      await expect(
        new URL(window.location.href).searchParams.has("token"),
      ).toBe(false);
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
