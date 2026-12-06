import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ChangePassword } from "./change-password";

const meta = preview.meta({
  title: "Módulos/Acesso/Alterar senha",
  component: ChangePassword,
});

const input = {
  currentPassword: "senha-atual-qa",
  password: "nova-senha-qa",
  confirmation: "nova-senha-qa",
};

async function submit(canvas: ReturnType<typeof within>) {
  await userEvent.type(
    canvas.getByLabelText("Senha atual"),
    input.currentPassword,
  );
  await userEvent.type(
    canvas.getByLabelText("Nova senha", { exact: true }),
    input.password,
  );
  await userEvent.type(
    canvas.getByLabelText("Confirme a nova senha"),
    input.confirmation,
  );
  await userEvent.click(canvas.getByRole("button", { name: "Alterar senha" }));
}

export const Alterada = meta.story({
  name: "ID-14 confirma a alteração e pede novo login",
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/change-password", async ({ request }) => {
        await expect(await request.json()).toEqual(input);
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await submit(canvas);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Senha alterada.",
    );
    await expect(
      canvas.getByRole("link", { name: "Ir para o login" }),
    ).toHaveAttribute("href", "/login");
  },
});

export const SenhaIncorreta = meta.story({
  name: "ID-14 permite correção quando a senha atual é incorreta",
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/auth/change-password", async ({ request }) => {
        await expect(await request.json()).toEqual(input);
        return HttpResponse.json(
          { title: "A senha atual está incorreta." },
          { status: 400 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    await submit(canvas);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "A senha atual está incorreta.",
    );
    await expect(
      canvas.getByRole("button", { name: "Alterar senha" }),
    ).toBeEnabled();
  },
});
