import { http, HttpResponse } from "msw";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Blocks } from "./blocks";
import type { Actor, ApiSchema } from "@/shared/api";
const actor: Actor = {
  id: "conta-qa",
  role: "dentist",
  clinicId: "clinica-qa",
  dentistId: "dentista-qa",
  notesAccess: false,
};

/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Bloqueios",
  component: Blocks,
  args: {
    actor,
    day: "2099-03-10",
    zone: "America/Sao_Paulo",
    units: [{ id: "unidade-qa", name: "Unidade Centro", active: true }],
    writable: true,
  },
  beforeEach: ({ msw }) => {
    let stored: ApiSchema<"ScheduleBlock"> | undefined;
    msw.use(
      http.get("/api/v1/schedule-blocks", () =>
        HttpResponse.json(stored ? [stored] : []),
      ),
      http.post("/api/v1/schedule-blocks", async ({ request }) => {
        const input = (await request.json()) as ApiSchema<"BlockInput">;
        stored = {
          id: "bloqueio-qa",
          dentistId: actor.dentistId!,
          unitId: input.unitId ?? null,
          start: input.start!,
          end: input.end!,
          reason: input.reason!,
        };
        return HttpResponse.json({ id: stored.id }, { status: 201 });
      }),
      http.delete("/api/v1/schedule-blocks/bloqueio-qa", () => {
        stored = undefined;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
});

type Canvas = ReturnType<typeof within>;

/** Abre o campo de escolha com busca e clica na opção pelo nome. */
async function choose(scope: Canvas, label: string, option: string | RegExp) {
  const input = scope.getByLabelText(label);
  await userEvent.click(input);
  const list = await waitFor(() => {
    const element = document.getElementById(
      input.getAttribute("aria-controls") ?? "",
    );
    if (!element) throw new Error("Lista de " + label + " fechada.");
    return element;
  });
  await userEvent.click(
    await within(list).findByRole("option", { name: option }),
  );
}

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

/** Abre o modal de novo bloqueio e preenche o período e o motivo. */
async function fillBlock(canvas: Canvas, reason: string, unit?: string) {
  await userEvent.click(
    await canvas.findByRole("button", { name: "Novo bloqueio" }),
  );
  const modal = await opened(canvas, "Novo bloqueio");
  const dialog = modal.dialog;
  if (unit) await choose(dialog, "Unidade (vazio para todas)", unit);
  await userEvent.type(
    dialog.getByLabelText("Início do bloqueio"),
    "2099-03-10T09:00",
  );
  await userEvent.type(
    dialog.getByLabelText("Fim do bloqueio"),
    "2099-03-10T10:00",
  );
  await userEvent.type(dialog.getByLabelText("Motivo do bloqueio"), reason);
  return modal;
}

/** Conclui a saída do aviso, como faria o fim da animação. */
async function dismissToast(text: string) {
  const notice = await within(document.body).findByText(text);
  fireEvent.animationEnd(notice.closest(".toast")!, {
    animationName: "toast-out",
  });
  await waitFor(() =>
    expect(within(document.body).queryByText(text)).toBeNull(),
  );
}

export const AgendaSemBloqueios = meta.story({
  play: async ({ canvas }) => {
    await shown(await canvas.findByText("Sem bloqueios neste dia."));
    await expect(
      canvas.getByRole("button", { name: "Novo bloqueio" }),
    ).toBeEnabled();
    // Fechar o modal sem preencher não pede confirmação nem cria bloqueio.
    await userEvent.click(
      canvas.getByRole("button", { name: "Novo bloqueio" }),
    );
    const { dialog, closed } = await opened(canvas, "Novo bloqueio");
    await userEvent.click(dialog.getByRole("button", { name: "Fechar" }));
    await closedBackTo(canvas, closed, "Novo bloqueio");
    await shown(canvas.getByText("Sem bloqueios neste dia."));
  },
});

export const CriarBloqueioGlobal = meta.story({
  play: async ({ canvas }) => {
    const { dialog, closed } = await fillBlock(canvas, "Reunião da equipe");
    await userEvent.click(
      dialog.getByRole("button", { name: "Adicionar bloqueio" }),
    );
    await shown(await canvas.findByText(/09:00.*Reunião da equipe/));
    await closedBackTo(canvas, closed, "Novo bloqueio");
    await dismissToast("Bloqueio adicionado.");
  },
});

export const BloquearELiberarUnidade = meta.story({
  play: async ({ canvas }) => {
    const { dialog, closed } = await fillBlock(
      canvas,
      "Manutenção da sala",
      "Unidade Centro",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Adicionar bloqueio" }),
    );
    await canvas.findByText(/09:00.*Manutenção da sala/);
    await closedBackTo(canvas, closed, "Novo bloqueio");
    await choose(canvas, "Bloqueio", /^Manutenção da sala · /);
    await userEvent.click(
      canvas.getByRole("button", { name: "Remover bloqueio" }),
    );
    await shown(await canvas.findByText("Sem bloqueios neste dia."));
    await expect(
      canvas.queryByRole("button", { name: "Remover bloqueio" }),
    ).toBeNull();
  },
});

export const Leitura = meta.story({
  args: { writable: false },
  play: async ({ canvas }) => {
    await shown(await canvas.findByText("Sem bloqueios neste dia."));
    await expect(
      canvas.queryByRole("button", { name: "Bloquear horário" }),
    ).toBeNull();
    await expect(canvas.queryByLabelText("Dentista do bloqueio")).toBeNull();
  },
});
