import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WhatsAppSenderLink } from "./whatsapp-sender-link";

const meta = preview.meta({ title: "Módulos/Vínculo de WhatsApp" });
const endpoint = "/api/v1/clinic/whatsapp/sender-link";
const link = {
  id: "10000000-0000-4000-8000-000000000199",
  sender: "+12025550118",
  source: "existing_twilio",
  state: "pending",
  requestedAt: "2026-12-06T19:00:00Z",
  changedAt: "2026-12-06T19:00:00Z",
};

export const PedidoDaCortesiaExigePlano = meta.story({
  render: () => <WhatsAppSenderLink editable requiresUpgrade />,
  beforeEach: ({ msw }) => {
    msw.use(http.get(endpoint, () => HttpResponse.json([link])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Aguardando verificação"),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "assine um plano" }),
    ).toHaveAttribute("href", "/painel#assinatura");
  },
});

export const SolicitaEDesvincula = meta.story({
  render: () => <WhatsAppSenderLink editable />,
  beforeEach: ({ msw }) => {
    let current: typeof link | undefined;
    let requests = 0;
    let removals = 0;
    msw.use(
      http.get(endpoint, async () => {
        await delay(200);
        return HttpResponse.json(current ? [current] : []);
      }),
      http.post(endpoint, async ({ request }) => {
        const input = await request.json();
        await expect(input).toEqual({
          sender: link.sender,
          source: link.source,
        });
        if (++requests === 1)
          return HttpResponse.json(
            { title: "Erro ao solicitar vínculo." },
            { status: 503 },
          );
        current = link;
        return HttpResponse.json(current);
      }),
      http.delete(endpoint + "/" + link.id, () => {
        if (++removals === 1)
          return HttpResponse.json(
            { title: "Erro ao desvincular remetente." },
            { status: 503 },
          );
        current = { ...link, state: "detached" };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Carregando vínculo do WhatsApp…"),
    ).toBeVisible();
    await userEvent.type(
      await canvas.findByRole("textbox", { name: /Número com código/ }),
      link.sender,
    );
    // Origem é um campo de escolha com busca: abre a lista e clica na opção.
    await userEvent.click(canvas.getByRole("combobox", { name: /Origem/ }));
    await userEvent.click(
      await canvas.findByRole("option", {
        name: "Remetente já cadastrado na Twilio",
      }),
    );
    await expect(canvas.getByRole("combobox", { name: /Origem/ })).toHaveValue(
      "Remetente já cadastrado na Twilio",
    );
    const submit = canvas.getByRole("button", { name: "Solicitar vínculo" });
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Erro ao solicitar vínculo.",
    );
    await userEvent.click(submit);
    await expect(
      await canvas.findByText("Aguardando verificação"),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Desvincular remetente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Erro ao desvincular remetente.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Desvincular remetente" }),
    );
    await expect(
      await canvas.findByText("Remetente desvinculado"),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Solicitar vínculo" }),
    ).toBeVisible();
  },
});

export const LeituraDaAprovacao = meta.story({
  render: () => <WhatsAppSenderLink editable={false} />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json([{ ...link, state: "approved" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Vínculo simulado aprovado"),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Desvincular remetente" }),
    ).toBeNull();
  },
});

export const RecusaAposVerificacao = meta.story({
  render: () => <WhatsAppSenderLink editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json([{ ...link, state: "rejected" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Solicitação recusada")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Solicitar vínculo" }),
    ).toBeVisible();
  },
});

export const RecuperaConsulta = meta.story({
  render: () => <WhatsAppSenderLink editable />,
  beforeEach: ({ msw }) => {
    let attempts = 0;
    msw.use(
      http.get(endpoint, () =>
        ++attempts === 1
          ? HttpResponse.json(
              { title: "Vínculo indisponível." },
              { status: 503 },
            )
          : HttpResponse.json([{ ...link, state: "verified" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Vínculo indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar vínculo" }),
    );
    await expect(
      await canvas.findByText("Titularidade verificada"),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

export const AmbienteSemSimulador = meta.story({
  render: () => (
    <section aria-label="Configurações">
      <WhatsAppSenderLink editable />
    </section>
  ),
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, async () => {
        await delay(200);
        return new HttpResponse(null, { status: 404 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const settings = within(canvas.getByLabelText("Configurações"));
    await expect(
      settings.getByText("Carregando vínculo do WhatsApp…"),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        settings.queryByText("Carregando vínculo do WhatsApp…"),
      ).toBeNull(),
    );
    await expect(settings.queryByRole("heading")).toBeNull();
    await expect(settings.queryByRole("alert")).toBeNull();
  },
});
