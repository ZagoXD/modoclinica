import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { ApiSchema } from "@/shared/api";
import { Governance } from "./governance";

/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

const meta = preview.meta({
  title: "Módulos/Privacidade",
  component: Governance,
});
const args = { zone: "America/Sao_Paulo", writable: true };
const root = "/api/v1";
const createdAt = "2026-03-10T12:00:00Z";
const initial: ApiSchema<"PrivacyRequest"> = {
  id: "protocolo-qa",
  kind: "access",
  status: "open",
  resolution: null,
  createdAt,
};
const grant = {
  id: "suporte-qa",
  operatorId: "operador-qa",
  ticket: "QA-101",
  purpose: "Conferir cadastro",
  expiresAt: "2026-03-10T13:00:00Z",
  revokedAt: null,
};
const requestPath = root + "/privacy/requests";

export const Protocolo = meta.story({
  name: "GV-03 a GV-07 busca, verificação, exportação de uso único e resolução",
  args,
  beforeEach: ({ msw }) => {
    let protocol: typeof initial | undefined;
    let prepared = false;
    msw.use(
      http.get(requestPath, async () => {
        await delay(50);
        return HttpResponse.json(protocol ? [protocol] : []);
      }),
      http.get(root + "/clinic/support-grants", () => HttpResponse.json([])),
      http.get(root + "/clinic/audit", () =>
        HttpResponse.json([
          {
            id: 1,
            actorId: null,
            action: "privacy.verified",
            objectId: initial.id,
            createdAt,
          },
        ]),
      ),
      http.post(root + "/patients/search", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          search: "Titular QA",
        });
        return HttpResponse.json([{ id: "titular-qa", name: "Titular QA" }]);
      }),
      http.post(requestPath, async ({ request }) => {
        await expect(await request.json()).toEqual({
          kind: "access",
          patientIds: ["titular-qa"],
        });
        protocol = initial;
        return HttpResponse.json({ id: initial.id }, { status: 201 });
      }),
      http.post(`${requestPath}/${initial.id}/verify`, async ({ request }) => {
        await expect(await request.json()).toEqual({ identityVerified: true });
        protocol = { ...initial, status: "verified" };
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`${requestPath}/${initial.id}/export`, () => {
        prepared = true;
        return HttpResponse.json({ expiresAt: createdAt });
      }),
      http.post(`${requestPath}/${initial.id}/download`, () => {
        if (!prepared)
          return HttpResponse.json(
            { title: "Exportação indisponível" },
            { status: 404 },
          );
        prepared = false;
        return HttpResponse.json({ protocol: initial.id, subjects: [] });
      }),
      http.post(`${requestPath}/${initial.id}/resolve`, async ({ request }) => {
        const { resolution } = (await request.json()) as { resolution: string };
        protocol = { ...initial, status: "resolved", resolution };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      canvas.getByLabelText("Nome ou CPF do titular"),
      "Titular QA",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Buscar cadastros do titular" }),
    );
    await userEvent.selectOptions(
      await canvas.findByLabelText("Cadastros do titular"),
      "titular-qa",
    );
    const kind = canvas.getByRole("combobox", { name: "Tipo de pedido" });
    await userEvent.click(kind);
    await userEvent.click(
      await within(
        document.getElementById(kind.getAttribute("aria-controls")!)!,
      ).findByRole("option", { name: "Acesso aos dados" }),
    );
    await expect(kind).toHaveValue("Acesso aos dados");
    await userEvent.click(
      canvas.getByRole("button", { name: "Abrir protocolo" }),
    );
    await userEvent.click(
      await canvas.findByLabelText("Identidade ou representação conferida"),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Verificar identidade" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Preparar exportação" }),
    );
    const download = await canvas.findByRole("button", {
      name: "Baixar exportação",
    });
    await userEvent.click(download);
    await waitFor(() =>
      expect(
        canvas.queryByRole("button", { name: "Baixar exportação" }),
      ).toBeNull(),
    );
    await userEvent.type(
      canvas.getByLabelText("Desfecho"),
      "Exportação entregue ao titular",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Encerrar protocolo" }),
    );
    await shown(await canvas.findByText("Exportação entregue ao titular"));
    await expect(
      canvas.queryByRole("button", { name: "Baixar exportação" }),
    ).toBeNull();
  },
});

export const Suporte = meta.story({
  name: "GV-09 e GV-10 concede e revoga suporte com duração",
  args,
  beforeEach: ({ msw }) => {
    const grants: ApiSchema<"SupportGrant">[] = [];
    msw.use(
      http.get(requestPath, () => HttpResponse.json([])),
      http.get(root + "/clinic/audit", () =>
        HttpResponse.json([
          {
            id: 2,
            actorId: "gestor-qa",
            action: "support.granted",
            objectId: grant.id,
            createdAt,
          },
        ]),
      ),
      http.get(root + "/clinic/support-grants", () =>
        HttpResponse.json(grants),
      ),
      http.post(root + "/clinic/support-grants", async ({ request }) => {
        await expect(await request.json()).toEqual({
          operatorEmail: "operador@example.test",
          ticket: grant.ticket,
          purpose: grant.purpose,
          minutes: 30,
        });
        grants.push(grant);
        return HttpResponse.json({ id: grant.id }, { status: 201 });
      }),
      http.post(root + "/clinic/support-grants/" + grant.id + "/revoke", () => {
        grants[0].revokedAt = createdAt;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const support = within(
      canvas.getByRole("region", { name: "Concessões de suporte" }),
    );
    await userEvent.type(
      support.getByLabelText("E-mail do operador"),
      "operador@example.test",
    );
    await userEvent.type(support.getByLabelText("Ticket"), grant.ticket);
    await userEvent.type(support.getByLabelText("Finalidade"), grant.purpose);
    await userEvent.click(
      support.getByRole("button", { name: "Conceder suporte" }),
    );
    await shown(await support.findByText(/Expira em/));
    await userEvent.click(
      support.getByRole("button", { name: "Revogar " + grant.ticket }),
    );
    await shown(await support.findByText("Revogada"));
  },
});

export const CorrecaoEmLeitura = meta.story({
  name: "GV-05 em leitura opera protocolo de correção sem ação de exportação",
  args: { ...args, writable: false },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(requestPath, () =>
        HttpResponse.json([
          { ...initial, status: "verified", kind: "correction" },
        ]),
      ),
      http.get(root + "/clinic/support-grants", () => HttpResponse.json([])),
      http.get(root + "/clinic/audit", () => HttpResponse.json([])),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Correção" }),
    );
    await shown(canvas.getByRole("button", { name: "Encerrar protocolo" }));
    await expect(
      canvas.queryByRole("button", { name: "Preparar exportação" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Conceder suporte" }),
    ).toBeNull();
  },
});
