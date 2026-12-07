import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Operations } from "./operations";

const meta = preview.meta({ title: "Módulos/Operação", component: Operations });
const root = "/api/v1/operations";
const clinic = {
  id: "clinica-qa",
  slug: "clinica-qa",
  name: "Clínica QA",
  plan: "solo",
  state: "active",
};

export const ClinicasEInteressesVazios = meta.story({
  beforeEach: ({ msw }) => {
    const clinics: (typeof clinic)[] = [];
    msw.use(
      http.get(`${root}/clinics`, () => HttpResponse.json(clinics)),
      http.get(`${root}/interests`, () => HttpResponse.json([])),
      http.post(`${root}/clinics`, async ({ request }) => {
        const { name, slug, plan } = (await request.json()) as Pick<
          typeof clinic,
          "name" | "slug" | "plan"
        >;
        const created = {
          ...clinic,
          name,
          slug,
          plan,
          id: `clinica-${clinics.length + 1}`,
        };
        clinics.push(created);
        return HttpResponse.json({ id: created.id }, { status: 201 });
      }),
      http.put(`${root}/clinics/:id/subscription`, () => HttpResponse.json({})),
      http.get(`${root}/support/:id/diagnostics`, () =>
        HttpResponse.json(
          { title: "Sem concessão de suporte." },
          { status: 404 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    const clinics = within(
      canvas.getByRole("region", { name: "Clínicas do piloto" }),
    );
    const interests = within(
      canvas.getByRole("region", { name: "Interesses recebidos" }),
    );
    await expect(await clinics.findByText("Nenhum registro.")).toBeVisible();
    await expect(await interests.findByText("Nenhum registro.")).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
    // Fechar sem preencher descarta o modal sem pedir confirmação.
    const open = clinics.getByRole("button", { name: "Nova clínica" });
    await userEvent.click(open);
    const creation = within(
      await canvas.findByRole("dialog", { name: "Nova clínica" }),
    );
    await userEvent.click(creation.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(open).toHaveFocus());
    await expect(
      canvas.queryByRole("alertdialog", { name: "Sair sem salvar?" }),
    ).toBeNull();
  },
});

export const FalhaSimuladaDeLeitura = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(`${root}/clinics`, () =>
        HttpResponse.json(
          { title: "Lista de clínicas indisponível." },
          { status: 503 },
        ),
      ),
      http.get(`${root}/interests`, () => HttpResponse.json([])),
      http.post(`${root}/clinics`, () =>
        HttpResponse.json(
          { title: "Provisionamento indisponível." },
          { status: 503 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Lista de clínicas indisponível.",
    );
    await expect(canvas.queryByText("Clínica QA")).toBeNull();
    const diagnostic = within(
      canvas.getByRole("region", { name: "Diagnóstico autorizado" }),
    );
    // Sem a lista, a escolha da clínica não oferece opções.
    await userEvent.click(diagnostic.getByLabelText("Clínica do diagnóstico"));
    await expect(
      await diagnostic.findByText("Nenhum resultado."),
    ).toBeInTheDocument();
    await expect(
      diagnostic.queryByRole("option", { name: "Clínica QA" }),
    ).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect(diagnostic.queryByRole("listbox")).toBeNull();
  },
});

export const Piloto = meta.story({
  name: "UI-07 provisiona, simula e recupera diagnóstico com concessão",
  beforeEach: ({ msw }) => {
    const clinics = [
      clinic,
      {
        ...clinic,
        id: "antiga-qa",
        slug: "antiga-qa",
        name: "Clínica anterior",
        state: "inativa para exemplo",
      },
    ];
    let supported = false;
    msw.use(
      http.get(root + "/clinics", async () => {
        await delay(50);
        return HttpResponse.json(clinics);
      }),
      http.get(root + "/interests", async () => {
        await delay(60);
        return HttpResponse.json([
          {
            id: "interesse-qa",
            name: "Recepção QA",
            clinic: "Clínica de interesse",
            email: "interesse@example.test",
            createdAt: "2026-03-10T12:00:00Z",
          },
        ]);
      }),
      http.post(root + "/clinics", async ({ request }) => {
        await expect(await request.json()).toEqual({
          name: "Clínica nova",
          slug: "clinica-nova",
          plan: "solo",
          adminName: "Admin QA",
          adminEmail: "admin@example.test",
        });
        clinics.push({
          ...clinic,
          id: "nova-qa",
          slug: "clinica-nova",
          name: "Clínica nova",
        });
        return HttpResponse.json({ id: "nova-qa" }, { status: 201 });
      }),
      http.put(
        root + "/clinics/" + clinic.id + "/subscription",
        async ({ request }) => {
          await expect(await request.json()).toMatchObject({
            eventId: expect.any(String),
            sequence: expect.any(Number),
            plan: "solo",
            overdueSince: "2026-03-10",
          });
          return HttpResponse.json({});
        },
      ),
      http.get(root + "/support/" + clinic.id + "/diagnostics", () => {
        if (!supported) {
          supported = true;
          return HttpResponse.json(
            { title: "Concessão indisponível" },
            { status: 404 },
          );
        }
        return HttpResponse.json({ ...clinic, timeZone: "America/Sao_Paulo" });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("interesse@example.test"),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /checkout|pagar|comprar/i }),
    ).toBeNull();
    // A nova clínica abre em um modal, que fecha ao concluir.
    await userEvent.click(canvas.getByRole("button", { name: "Nova clínica" }));
    const creation = within(
      await canvas.findByRole("dialog", { name: "Nova clínica" }),
    );
    await userEvent.type(
      creation.getByLabelText("Nome da nova clínica"),
      "Clínica nova",
    );
    await userEvent.type(
      creation.getByLabelText("Identificador da clínica"),
      "clinica-nova",
    );
    await userEvent.click(creation.getByLabelText("Plano da nova clínica"));
    await userEvent.click(
      await creation.findByRole("option", { name: "Solo" }),
    );
    await userEvent.type(
      creation.getByLabelText("Nome do administrador"),
      "Admin QA",
    );
    await userEvent.type(
      creation.getByLabelText("E-mail do administrador"),
      "admin@example.test",
    );
    await userEvent.click(
      creation.getByRole("button", { name: "Adicionar clínica" }),
    );
    await expect(
      await within(document.body).findByText(
        "Clínica criada e convite enviado.",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(canvas.queryByRole("dialog", { name: "Nova clínica" })).toBeNull(),
    );
    await expect(
      await within(
        canvas.getByRole("region", { name: "Clínicas do piloto" }),
      ).findByText("Clínica nova"),
    ).toBeVisible();
    const billing = within(
      canvas.getByRole("region", { name: "Simular cobrança" }),
    );
    await userEvent.click(billing.getByLabelText("Clínica da simulação"));
    await userEvent.click(
      await billing.findByRole("option", { name: clinic.name }),
    );
    await userEvent.type(
      billing.getByLabelText(/Em atraso desde/),
      "2026-03-10",
    );
    await userEvent.click(
      billing.getByRole("button", { name: "Aplicar simulação" }),
    );
    await expect(await billing.findByText("Operação concluída.")).toBeVisible();
    const diagnostic = within(
      canvas.getByRole("region", { name: "Diagnóstico autorizado" }),
    );
    await userEvent.click(diagnostic.getByLabelText("Clínica do diagnóstico"));
    await userEvent.click(
      await diagnostic.findByRole("option", { name: clinic.name }),
    );
    await userEvent.click(
      diagnostic.getByRole("button", { name: "Consultar diagnóstico" }),
    );
    await expect(await diagnostic.findByRole("alert")).toHaveTextContent(
      "Concessão indisponível",
    );
    await userEvent.click(
      diagnostic.getByRole("button", { name: "Consultar diagnóstico" }),
    );
    await expect(
      await diagnostic.findByText(/America\/Sao_Paulo/),
    ).toBeVisible();
  },
});
