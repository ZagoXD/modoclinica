import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Actor, ApiSchema } from "@/shared/api";
import { Patients } from "./patients";

const actor: Actor = {
  id: "gestor-qa",
  clinicId: "clinica-qa",
  dentistId: null,
  role: "admin",
  notesAccess: false,
};
const patient: ApiSchema<"PatientSummary"> = {
  id: "paciente-qa",
  dentistId: "dentista-qa",
  name: "Paciente QA",
  state: "active",
  ageGroup: "adult",
  cpfMasked: "***.***.***-25",
  phone: "11911112222",
  email: null,
  planId: null,
  whatsApp: false,
};
const contact: ApiSchema<"Responsible"> = {
  id: "responsavel-qa",
  name: "Pessoa responsável",
  relation: "Mãe",
  phone: "11922223333",
  email: null,
  legal: true,
  primaryContact: true,
  active: true,
};
const note: ApiSchema<"PatientNote"> = {
  id: "nota-qa",
  authorId: "outro-profissional",
  authorName: "Autora QA",
  parentId: null,
  body: "Nota fictícia",
  createdAt: "2026-03-10T13:00:00Z",
};
const visit = {
  id: "consulta-qa",
  start: "2026-03-10T13:00:00Z",
  procedureName: "Avaliação",
  status: "confirmed",
};
const root = "/api/v1";
const record = `/patients/${patient.id}`;
const ready = { actor, writable: true, zone: "America/Sao_Paulo" };
const detail = { patient, cpf: "52998224725", card: null, dateOfBirth: null };
const references = [
  http.get(root + "/dentists", () =>
    HttpResponse.json([
      { id: patient.dentistId, name: "Dentista QA", state: "active" },
      { id: "rascunho", name: "Dentista rascunho", state: "draft" },
    ]),
  ),
  http.get(root + "/insurance-plans", () => HttpResponse.json([])),
];
const meta = preview.meta({ title: "Módulos/Pacientes", component: Patients });

export const CadastroEEdicao = meta.story({
  name: "PA-02 e PA-05 CPF duplicado abre a ficha e permite atualizar o paciente",
  args: ready,
  beforeEach: ({ msw }) => {
    let name = patient.name;
    msw.use(
      ...references,
      http.get(root + "/patients", () =>
        HttpResponse.json([{ ...patient, name }]),
      ),
      http.get(root + record, () =>
        HttpResponse.json({ ...detail, patient: { ...patient, name } }),
      ),
      http.post(root + "/patients", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          dentistId: patient.dentistId,
          cpf: "52998224725",
        });
        return HttpResponse.json(
          {
            title: "CPF já cadastrado",
            code: "duplicate_cpf",
            patientId: patient.id,
          },
          { status: 409 },
        );
      }),
      http.put(root + record, async ({ request }) => {
        const input = (await request.json()) as ApiSchema<"PatientInput">;
        await expect(input).toMatchObject({
          dentistId: patient.dentistId,
          name: "Paciente atualizado",
        });
        name = input.name!;
        return HttpResponse.json({ id: patient.id, repeatedPhone: true });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(patient.cpfMasked!)).toBeVisible();
    await expect(canvas.queryByText(detail.cpf)).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar paciente" }),
    );
    await userEvent.selectOptions(
      canvas.getByLabelText("Dentista do paciente"),
      patient.dentistId,
    );
    await expect(
      within(canvas.getByLabelText("Dentista do paciente")).queryByRole(
        "option",
        { name: "Dentista rascunho" },
      ),
    ).toBeNull();
    await userEvent.type(
      canvas.getByLabelText("Nome do paciente"),
      "Paciente duplicado",
    );
    await userEvent.type(canvas.getByLabelText("CPF"), detail.cpf);
    await userEvent.click(
      canvas.getByRole("button", { name: "Cadastrar paciente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "CPF já cadastrado",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Abrir cadastro existente" }),
    );
    const name = await canvas.findByLabelText("Nome do paciente");
    await userEvent.clear(name);
    await userEvent.type(name, "Paciente atualizado");
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar paciente" }),
    );
    await expect(
      await canvas.findByText(/Este telefone também está/),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("heading", { name: "Paciente atualizado" }),
    ).toBeVisible();
  },
});

export const Abas = meta.story({
  name: "PA-06 a PA-10 responsáveis, notas e histórico em abas distintas",
  args: ready,
  beforeEach: ({ msw }) => {
    const contacts = [
      contact,
      {
        ...contact,
        id: "outro-qa",
        name: "Outro responsável",
        primaryContact: false,
      },
    ];
    const notes = [
      note,
      {
        ...note,
        id: "adendo-qa",
        parentId: note.id,
        authorName: null,
        body: "Adendo fictício",
      },
    ];
    msw.use(
      ...references,
      http.get(root + "/patients", () => HttpResponse.json([patient])),
      http.get(root + record, () => HttpResponse.json(detail)),
      http.get(root + record + "/responsibles", () =>
        HttpResponse.json(contacts),
      ),
      http.put(
        root + record + "/responsibles/" + contact.id,
        async ({ request }) => {
          const input = (await request.json()) as typeof contact;
          contacts[0] = { ...contacts[0], name: input.name };
          return HttpResponse.json({ id: contact.id });
        },
      ),
      http.post(root + record + "/responsibles", async ({ request }) => {
        const input = (await request.json()) as typeof contact;
        contacts.push({ ...input, id: "novo-qa" });
        return HttpResponse.json({ id: "novo-qa" }, { status: 201 });
      }),
      http.get(root + record + "/notes", () => HttpResponse.json(notes)),
      http.post(root + record + "/notes", async ({ request }) => {
        const input = (await request.json()) as ApiSchema<"NoteInput">;
        await expect(input).toMatchObject({
          parentId: note.id,
          body: "Adendo registrado",
        });
        notes.push({
          ...note,
          id: "salvo-qa",
          body: input.body!,
          parentId: input.parentId,
        });
        return HttpResponse.json({ id: "salvo-qa" }, { status: 201 });
      }),
      http.get(root + "/appointments", ({ request }) => {
        const params = new URL(request.url).searchParams;
        return HttpResponse.json(
          params.get("from")?.startsWith("2026-03-10") ? [] : [visit],
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: patient.name }),
    );
    const data = await canvas.findByRole("tab", { name: "Dados" });
    data.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      canvas.getByRole("tab", { name: "Responsáveis" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.click(
      await canvas.findByRole("button", { name: contact.name }),
    );
    const name = canvas.getByLabelText("Nome do responsável");
    await userEvent.clear(name);
    await userEvent.type(name, "Responsável atualizado");
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar responsável" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Responsável atualizado" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Novo responsável" }),
    );
    await userEvent.type(
      canvas.getByLabelText("Nome do responsável"),
      "Pessoa nova",
    );
    await userEvent.type(canvas.getByLabelText("Vínculo"), "Pai");
    await userEvent.type(
      canvas.getByLabelText("Telefone do responsável"),
      "11944445555",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar responsável" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Pessoa nova" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Notas internas" }));
    await expect(await canvas.findByText(/Autor indisponível/)).toBeVisible();
    await userEvent.type(
      canvas.getByLabelText("Nota operacional"),
      "Adendo registrado",
    );
    await userEvent.selectOptions(
      canvas.getByLabelText("Adendo de uma nota"),
      note.id,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Salvar nota" }));
    await expect(await canvas.findByText("Adendo registrado")).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Histórico" }));
    const history = within(
      canvas.getByRole("region", { name: "Histórico de consultas" }),
    );
    await expect(await history.findByText(/Avaliação/)).toBeVisible();
    const date = history.getByLabelText("Data do histórico");
    await userEvent.clear(date);
    await userEvent.type(date, "2026-03-10");
    await expect(date).toHaveValue("2026-03-10");
    await expect(
      await history.findByText(
        "Sem consultas nesta data.",
        {},
        { timeout: 4000 },
      ),
    ).toBeVisible();
  },
});

export const ConsultaRestrita = meta.story({
  name: "UI-05 recepção sem concessão consulta a ficha sem notas e sem escrita",
  args: { ...ready, actor: { ...actor, role: "reception" }, writable: false },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      ...references,
      http.get(root + "/patients", () => HttpResponse.json([patient])),
      http.get(root + record, () =>
        HttpResponse.json({ ...detail, patient: { ...patient, phone: null } }),
      ),
      http.get(root + record + "/responsibles", () =>
        HttpResponse.json([contact]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: patient.name }),
    );
    await expect(await canvas.findByText(/Sem telefone/)).toBeVisible();
    await expect(
      canvas.queryByRole("tab", { name: "Notas internas" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Salvar paciente" }),
    ).toBeNull();
    await userEvent.click(canvas.getByRole("tab", { name: "Responsáveis" }));
    await expect(await canvas.findByText(/Pessoa responsável/)).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Adicionar responsável" }),
    ).toBeNull();
  },
});

export const BuscaEPaginacao = meta.story({
  name: "PA-01 e PA-03 paginação, filtro e busca mudam o escopo da lista",
  args: ready,
  beforeEach: ({ msw }) => {
    const page = Array.from({ length: 50 }, (_, i) => ({
      ...patient,
      id: `p-${i}`,
      name: `Paciente ${i + 1}`,
    }));
    msw.use(
      ...references,
      http.get(root + "/patients", ({ request }) => {
        const params = new URL(request.url).searchParams;
        return HttpResponse.json(
          params.get("offset") === "50" ? [patient] : page,
        );
      }),
      http.post(root + "/patients/search", async ({ request }) => {
        await expect(await request.json()).toEqual({
          search: "52998224725",
          offset: 0,
          dentistId: patient.dentistId,
        });
        return HttpResponse.json([patient]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Próxima página" }),
    );
    await expect(
      await canvas.findByRole("button", { name: patient.name }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Página anterior" }),
    );
    await expect(
      await canvas.findByRole("button", { name: /^Paciente 50$/ }),
    ).toBeVisible();
    await userEvent.selectOptions(
      canvas.getByLabelText("Filtrar por dentista"),
      patient.dentistId,
    );
    await userEvent.type(
      canvas.getByLabelText("Nome, CPF ou telefone"),
      "52998224725",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Buscar" }));
    await expect(
      await canvas.findByRole("button", { name: patient.name }),
    ).toBeVisible();
  },
});

export const SessaoRevogada = meta.story({
  name: "PA-04 dentista recebe retorno de sessão revogada ao abrir a ficha",
  args: {
    ...ready,
    actor: { ...actor, role: "dentist", dentistId: patient.dentistId },
  },
  beforeEach: ({ msw }) => {
    msw.use(
      ...references,
      http.get(root + "/patients", async () => {
        await delay(80);
        return HttpResponse.json([patient]);
      }),
      http.get(root + record, () =>
        HttpResponse.json({ title: "Sessão encerrada" }, { status: 401 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByLabelText("Filtrar por dentista")).toBeNull();
    await userEvent.click(
      await canvas.findByRole("button", { name: patient.name }),
    );
    await waitFor(() =>
      expect(canvas.getByRole("alert")).toHaveTextContent("Sessão encerrada"),
    );
    await expect(
      canvas.getByText("Entre novamente para continuar."),
    ).toBeVisible();
  },
});

export const NovoPacienteDaRecepcao = meta.story({
  name: "PA-02 recepção corrige entrada rejeitada e salva sem mudar o escopo",
  args: { ...ready, actor: { ...actor, role: "reception" } },
  beforeEach: ({ msw }) => {
    let attempt = 0;
    msw.use(
      ...references,
      http.get(root + "/patients", () =>
        HttpResponse.json(attempt < 2 ? [] : [patient]),
      ),
      http.get(root + record, () => HttpResponse.json(detail)),
      http.post(root + "/patients", () => {
        attempt++;
        return attempt === 1
          ? HttpResponse.json(
              { title: "Confira o telefone", code: "invalid_phone" },
              { status: 400 },
            )
          : HttpResponse.json(
              { id: patient.id, repeatedPhone: false },
              { status: 201 },
            );
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar paciente" }),
    );
    const dentist = await canvas.findByLabelText("Dentista do paciente");
    await within(dentist).findByRole("option", { name: "Dentista QA" });
    await userEvent.selectOptions(dentist, patient.dentistId);
    await expect(
      within(canvas.getByLabelText("Situação do paciente")).queryByRole(
        "option",
        { name: "Inativo" },
      ),
    ).toBeNull();
    await userEvent.type(
      canvas.getByLabelText("Nome do paciente"),
      patient.name,
    );
    await userEvent.type(canvas.getByLabelText("Telefone do paciente"), "1");
    const submit = canvas.getByRole("button", { name: "Cadastrar paciente" });
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Confira o telefone",
    );
    await expect(
      canvas.queryByRole("button", { name: "Abrir cadastro existente" }),
    ).toBeNull();
    await userEvent.clear(canvas.getByLabelText("Telefone do paciente"));
    await userEvent.type(
      canvas.getByLabelText("Telefone do paciente"),
      patient.phone!,
    );
    await userEvent.click(submit);
    await expect(await canvas.findByText("Paciente salvo.")).toBeVisible();
    await expect(
      await canvas.findByRole("tab", { name: "Dados" }),
    ).toBeVisible();
  },
});

export const NotasSemEscrita = meta.story({
  name: "PA-09 concessão permite ler nota com cobrança em modo somente leitura",
  args: {
    ...ready,
    actor: { ...actor, role: "reception", notesAccess: true },
    writable: false,
  },
  beforeEach: ({ msw }) => {
    msw.use(
      ...references,
      http.get(root + "/patients", () => HttpResponse.json([patient])),
      http.get(root + record, () => HttpResponse.json(detail)),
      http.get(root + record + "/notes", () => HttpResponse.json([note])),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: patient.name }),
    );
    await userEvent.click(
      await canvas.findByRole("tab", { name: "Notas internas" }),
    );
    await expect(await canvas.findByText(note.body)).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Salvar nota" }),
    ).toBeNull();
  },
});
