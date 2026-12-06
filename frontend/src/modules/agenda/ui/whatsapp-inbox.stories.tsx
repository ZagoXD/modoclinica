import { useState } from "react";
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Actor, ApiSchema } from "@/shared/api";
import { WhatsAppInboxPanel } from "./whatsapp-inbox";

const inbox = "/api/v1/clinic/whatsapp/inbox";
const actor: Actor = {
  id: "recepcao-qa",
  role: "reception",
  clinicId: "clinica-qa",
  dentistId: null,
  notesAccess: false,
};
const first: ApiSchema<"WhatsAppInboxItem"> = {
  id: "815b1645-2116-45b1-9366-4fe1c349474c",
  kind: "message",
  body: "Posso remarcar minha consulta?",
  phone: "+5511999990000",
  receivedAt: "2026-12-06T14:00:00Z",
};
const review: ApiSchema<"WhatsAppInboxItem"> = {
  ...first,
  id: "7c1b1ca4-1954-441d-a08c-c81f5d528d63",
  kind: "confirmation_review",
  body: null,
};
const args = { actor, writable: true, zone: "America/Sao_Paulo" };
const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Caixa WhatsApp",
  component: WhatsAppInboxPanel,
  args,
});

export const Carregamento = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(inbox, async () => {
        await delay("infinite");
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando mensagens de WhatsApp" }),
    ).toBeVisible();
    await expect(
      canvas.queryByText("Nenhuma mensagem pendente."),
    ).not.toBeInTheDocument();
  },
});

export const Vazia = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(inbox, () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhuma mensagem pendente."),
    ).toBeVisible();
  },
});

export const MensagensEmLeitura = meta.story({
  args: { actor: { ...actor, role: "admin" }, writable: false },
  beforeEach: ({ msw }) => {
    msw.use(http.get(inbox, () => HttpResponse.json([first, review])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Confirmação a revisar"),
    ).toBeVisible();
    await expect(canvas.getByText(first.body!)).toBeVisible();
    await expect(canvas.getAllByText(first.phone)).toHaveLength(2);
    await expect(
      canvas.queryByRole("button", { name: "Resolver" }),
    ).not.toBeInTheDocument();
  },
});

export const RecuperaAListagem = meta.story({
  beforeEach: ({ msw }) => {
    let failed = false;
    msw.use(
      http.get(inbox, () => {
        if (failed) return HttpResponse.json([first]);
        failed = true;
        return HttpResponse.json(
          { title: "Caixa temporariamente indisponível." },
          { status: 503 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Caixa temporariamente indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar carregar novamente" }),
    );
    await expect(await canvas.findByText(first.body!)).toBeVisible();
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
});

export const ResolucaoComRecuperacao = meta.story({
  beforeEach: ({ msw }) => {
    let requestCount = 0;
    let pending = true;
    msw.use(
      http.get(inbox, () => HttpResponse.json(pending ? [first] : [])),
      http.put(inbox + "/" + first.id + "/resolve", async () => {
        requestCount += 1;
        await delay(80);
        if (requestCount === 1) return new HttpResponse(null, { status: 503 });
        pending = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const resolve = await canvas.findByRole("button", { name: "Resolver" });
    await userEvent.click(resolve);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não foi possível resolver a mensagem.",
    );
    await expect(canvas.getByText(first.body!)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Resolver" }));
    await expect(
      await canvas.findByText("Mensagem marcada como resolvida."),
    ).toBeVisible();
    await expect(
      await canvas.findByText("Nenhuma mensagem pendente."),
    ).toBeVisible();
  },
});

export const PaginaEVolta = meta.story({
  beforeEach: ({ msw }) => {
    const rows = Array.from({ length: 50 }, (_, index) => ({
      ...first,
      id: String(index),
      body: "Mensagem da página 1",
    }));
    msw.use(
      http.get(inbox, ({ request }) => {
        const offset = new URL(request.url).searchParams.get("offset");
        return HttpResponse.json(offset === "50" ? [review] : rows);
      }),
      http.put(
        inbox + "/" + review.id + "/resolve",
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    const next = await canvas.findByRole("button", {
      name: "Próximas mensagens",
    });
    await userEvent.click(next);
    await expect(
      await canvas.findByText("Confirmação a revisar"),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Mensagens anteriores" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Próximas mensagens" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Resolver" }),
    );
    await expect(
      await canvas.findByText("Mensagem marcada como resolvida."),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("button", { name: "Próximas mensagens" }),
    ).toBeVisible();
  },
});

export const DentistaSemCaixa = meta.story({
  render: () => (
    <div>
      <p>Perfil de dentista</p>
      <WhatsAppInboxPanel {...args} actor={{ ...actor, role: "dentist" }} />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Perfil de dentista")).toBeVisible();
    await expect(
      canvas.queryByRole("heading", { name: "Caixa de WhatsApp" }),
    ).not.toBeInTheDocument();
  },
});

export const TrocaDeClinica = meta.story({
  render: function TenantFixture() {
    const [current, setCurrent] = useState(actor);
    return (
      <div data-story-whatsapp-clinic={current.clinicId}>
        <button
          type="button"
          onClick={() => setCurrent({ ...actor, clinicId: "outra-clinica" })}
        >
          Abrir outra clínica de teste
        </button>
        <WhatsAppInboxPanel {...args} actor={current} />
      </div>
    );
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(inbox, async () => {
        const tenant = document
          .querySelector("[data-story-whatsapp-clinic]")
          ?.getAttribute("data-story-whatsapp-clinic");
        if (tenant === actor.clinicId) return HttpResponse.json([first]);
        await delay(100);
        return HttpResponse.json([
          { ...review, body: "Mensagem da segunda clínica." },
        ]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(first.body!)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Abrir outra clínica de teste" }),
    );
    await expect(canvas.queryByText(first.body!)).not.toBeInTheDocument();
    await expect(
      await canvas.findByText("Mensagem da segunda clínica."),
    ).toBeVisible();
  },
});
