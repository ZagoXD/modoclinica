import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Access } from "./access";
import { Subscription } from "./subscription";
import type { User } from "../model/users";

const meta = preview.meta({ title: "Módulos/Acessos" });
const reception: User = {
  id: "recepcao-qa",
  displayName: "Recepção QA",
  email: "recepcao@example.test",
  role: "reception",
  dentistId: null,
  active: true,
  pendingInvite: true,
  notesAccess: false,
};
const admin: User = {
  ...reception,
  id: "admin-qa",
  displayName: "Administração QA",
  role: "admin",
  email: "admin@example.test",
  pendingInvite: false,
};
const inactive: User = {
  ...reception,
  id: "inativo-qa",
  displayName: "Inativo QA",
  email: "inativo@example.test",
  pendingInvite: false,
  active: false,
};
const root = "/api/v1/clinic/users";
const subscription = {
  plan: {
    code: "solo",
    name: "Solo",
    monthlyBrl: 79,
    dentists: 1,
    units: 1,
    logins: 2,
  },
};

export const Administracao = meta.story({
  name: "ID-03 a ID-06 convite, reemissão, ativação e notas",
  render: () => (
    <>
      <Access writable />
      <Subscription allowed />
    </>
  ),
  beforeEach: ({ msw }) => {
    const users = [{ ...reception }, admin, inactive];
    msw.use(
      http.get(root, async () => {
        await delay(60);
        return HttpResponse.json(users);
      }),
      http.post(root + "/invite", async ({ request }) => {
        const input = (await request.json()) as Pick<User, "role" | "email"> & {
          name: string;
        };
        users.push({
          ...reception,
          id: "convidado-qa",
          email: input.email,
          displayName: input.name,
          role: input.role,
        });
        return HttpResponse.json({ id: "convidado-qa" }, { status: 201 });
      }),
      http.post(
        root + "/" + reception.id + "/reissue",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.put(root + "/" + reception.id + "/active", async ({ request }) => {
        users[0].active = ((await request.json()) as { value: boolean }).value;
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(
        root + "/" + reception.id + "/notes-access",
        async ({ request }) => {
          users[0].notesAccess = (
            (await request.json()) as { value: boolean }
          ).value;
          return new HttpResponse(null, { status: 204 });
        },
      ),
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          overdueSince: null,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/79,00/)).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: reception.displayName }),
    );
    const account = () =>
      within(canvas.getByRole("region", { name: reception.displayName }));
    await userEvent.click(
      account().getByRole("button", { name: "Reenviar convite" }),
    );
    await expect(
      await account().findByText("Operação concluída."),
    ).toBeVisible();
    await userEvent.click(
      account().getByRole("button", { name: "Conceder acesso a notas" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Revogar acesso a notas" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Conceder acesso a notas" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Revogar acesso a notas" }),
    ).toBeVisible();
    await userEvent.click(
      account().getByRole("button", { name: "Desativar acesso" }),
    );
    const reactivate = await canvas.findByRole("button", {
      name: "Reativar acesso",
    });
    await expect(
      account().queryByRole("button", { name: "Reenviar convite" }),
    ).toBeNull();
    await userEvent.click(reactivate);
    await expect(
      await canvas.findByRole("button", { name: "Reenviar convite" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: admin.displayName }),
    );
    await expect(
      canvas.queryByRole("button", { name: /acesso a notas/ }),
    ).toBeNull();
    await userEvent.type(
      canvas.getByLabelText("Nome do convidado"),
      "Convidado QA",
    );
    await userEvent.type(
      canvas.getByLabelText("E-mail do convidado"),
      "convite@example.test",
    );
    await userEvent.selectOptions(canvas.getByLabelText("Papel"), "reception");
    await userEvent.click(
      canvas.getByRole("button", { name: "Convidar usuário" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Convidado QA" }),
    ).toBeVisible();
  },
});

export const Suspensao = meta.story({
  name: "CM-02 assinatura suspensa mostra dias em atraso e restringe mutações",
  render: () => (
    <>
      <Access writable={false} />
      <Subscription allowed />
    </>
  ),
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () => HttpResponse.json([admin])),
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          overdueSince: "2026-03-01",
          state: {
            code: "suspended",
            canOperate: false,
            daysOverdue: 8,
            showNotice: true,
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Dias em atraso na simulação: 8/),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: admin.displayName }),
    );
    await expect(
      canvas.queryByRole("button", { name: "Convidar usuário" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Desativar acesso" }),
    ).toBeNull();
  },
});

export const ResumoIndisponivel = meta.story({
  name: "CM-02 consulta de assinatura desligada pelo contexto",
  render: () => <Subscription allowed={false} />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Plano e assinatura simulada" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("status")).toBeNull();
  },
});

export const Carencia = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          overdueSince: "2026-03-01",
          state: {
            code: "grace",
            canOperate: true,
            daysOverdue: 2,
            showNotice: true,
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Em carência")).toBeVisible();
    await expect(
      canvas.getByText(/Dias em atraso na simulação: 2/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /pagar|checkout/i }),
    ).toBeNull();
  },
});

export const FalhaNaAssinaturaSimulada = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json(
          { title: "Resumo da assinatura indisponível." },
          { status: 503 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Resumo da assinatura indisponível.",
    );
    await expect(canvas.queryByText(/Dias em atraso/)).toBeNull();
  },
});
