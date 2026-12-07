import { http, HttpResponse } from "msw";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { ApiSchema } from "@/shared/api";
import { Contacts } from "./contacts";

const path = "/patients/paciente-qa/responsibles";

/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Responsáveis",
  component: Contacts,
});

type Canvas = ReturnType<typeof within>;

/**
 * Encontra o modal aberto. O navegador avisa o fechamento numa tarefa
 * seguinte, e só então o foco volta a quem o abriu; `closed` espera esse aviso.
 */
async function opened(canvas: Canvas, name: string) {
  const element = await canvas.findByRole("dialog", { name });
  const closed = new Promise<void>((resolve) =>
    element.addEventListener("close", () => resolve(), { once: true }),
  );
  return { dialog: within(element), closed };
}

/** O modal fechou e devolveu o foco ao botão que o abriu. */
async function closedBackTo(
  canvas: Canvas,
  closed: Promise<void>,
  opener: string,
) {
  await closed;
  await expect(canvas.getByRole("button", { name: opener })).toHaveFocus();
}

export const ResponsavelLegal = meta.story({
  args: { path, editable: true },
  beforeEach: ({ msw }) => {
    let contacts: ApiSchema<"Responsible">[] = [
      {
        id: "responsavel-qa",
        name: "Responsável QA",
        relation: "Mãe",
        phone: "11922223333",
        email: null,
        legal: true,
        primaryContact: true,
        active: true,
      },
    ];
    msw.use(
      http.get("/api/v1" + path, () => HttpResponse.json(contacts)),
      http.post("/api/v1" + path, async ({ request }) => {
        const details = (await request.json()) as Omit<
          ApiSchema<"Responsible">,
          "id"
        >;
        const item = { ...details, id: "contato-" + contacts.length };
        contacts.push(item);
        return HttpResponse.json({ id: item.id }, { status: 201 });
      }),
      http.put("/api/v1" + path + "/:id", async ({ request, params }) => {
        const details = (await request.json()) as Omit<
          ApiSchema<"Responsible">,
          "id"
        >;
        contacts = contacts.map((row) =>
          row.id === params.id ? { ...details, id: row.id } : row,
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await shown(await canvas.findByRole("button", { name: "Responsável QA" }));
    await shown(canvas.getByRole("button", { name: "Novo responsável" }));
  },
});

export const EditarResponsavel = ResponsavelLegal.extend({
  name: "Atualizar responsável legal e refletir o novo nome na ficha",
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Responsável QA" }),
    );
    const name = canvas.getByLabelText("Nome do responsável");
    await userEvent.clear(name);
    await userEvent.type(name, "Responsável atualizado");
    await expect(
      canvas.getByRole("checkbox", { name: "Responsável legal" }),
    ).toBeChecked();
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar responsável" }),
    );
    await shown(
      await canvas.findByRole("button", { name: "Responsável atualizado" }),
    );
  },
});

export const AdicionarResponsavel = ResponsavelLegal.extend({
  name: "Adicionar responsável pelo modal e avisar a conclusão",
  play: async ({ canvas }) => {
    await canvas.findByRole("button", { name: "Responsável QA" });
    // Fechar sem preencher não cria registro.
    await userEvent.click(
      canvas.getByRole("button", { name: "Novo responsável" }),
    );
    const empty = await opened(canvas, "Novo responsável");
    await userEvent.click(empty.dialog.getByRole("button", { name: "Fechar" }));
    await closedBackTo(canvas, empty.closed, "Novo responsável");
    await userEvent.click(
      canvas.getByRole("button", { name: "Novo responsável" }),
    );
    const { dialog, closed } = await opened(canvas, "Novo responsável");
    await expect(
      dialog.getByRole("checkbox", { name: "Vínculo ativo" }),
    ).toBeChecked();
    await userEvent.type(
      dialog.getByLabelText("Nome do responsável"),
      "Pessoa nova",
    );
    await userEvent.type(dialog.getByLabelText("Vínculo"), "Pai");
    await userEvent.type(
      dialog.getByLabelText("Telefone do responsável"),
      "11944445555",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Adicionar responsável" }),
    );
    await shown(await canvas.findByRole("button", { name: "Pessoa nova" }));
    await closedBackTo(canvas, closed, "Novo responsável");
    const toast = await within(document.body).findByText(
      "Responsável adicionado.",
      { selector: ".toast" },
    );
    fireEvent.animationEnd(toast, { animationName: "toast-out" });
    await waitFor(() => expect(toast).not.toBeInTheDocument());
  },
});

export const SemResponsavelEmLeitura = meta.story({
  args: { path, editable: false },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1" + path, () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await shown(await canvas.findByText("Nenhum registro."));
    await expect(
      canvas.queryByRole("button", { name: "Novo responsável" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Adicionar responsável" }),
    ).toBeNull();
  },
});
