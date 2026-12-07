import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DemoWhatsApp } from "./demo-whatsapp";

const meta = preview.meta({ title: "Módulos/WhatsApp da demonstração" });
const endpoint = "/api/v1/clinic/whatsapp/demo-channel";
const sender = "+12025550101";

export const VinculaEPausa = meta.story({
  render: () => <DemoWhatsApp editable />,
  beforeEach: ({ msw }) => {
    let enabled = false;
    let linked = false;
    let attempts = 0;
    let removals = 0;
    let reads = 0;
    msw.use(
      http.get(endpoint, async () => {
        if (++reads === 1) {
          await delay(200);
          return HttpResponse.json(
            { title: "Consulta indisponível." },
            { status: 503 },
          );
        }
        return HttpResponse.json({
          sender: linked ? sender : null,
          enabled,
          linked,
        });
      }),
      http.put(endpoint, async ({ request }) => {
        const input = (await request.json()) as {
          enabled: boolean;
          sender?: string;
        };
        await expect(input.enabled).toBe(!enabled);
        if (!linked && input.sender !== sender)
          return HttpResponse.json(
            {
              title:
                "Informe o número Twilio autorizado para esta demonstração.",
            },
            { status: 400 },
          );
        if (linked) await expect(input.sender).toBeUndefined();
        if (++attempts === 1)
          return HttpResponse.json(
            { title: "Canal indisponível." },
            { status: 503 },
          );
        enabled = !enabled;
        linked = true;
        return HttpResponse.json({ sender, enabled, linked });
      }),
      http.delete(endpoint, () => {
        if (++removals === 1)
          return HttpResponse.json(
            { title: "Falha ao desvincular." },
            { status: 503 },
          );
        linked = false;
        enabled = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Carregando remetente…")).toBeVisible();
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Consulta indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar remetente" }),
    );
    await expect(
      await canvas.findByText("Nenhum remetente vinculado"),
    ).toBeVisible();
    await expect(canvas.queryByText(sender, { exact: false })).toBeNull();
    const number = canvas.getByRole("textbox", {
      name: "Número Twilio com código do país",
    });
    await expect(number).toHaveValue("");
    await userEvent.type(number, "+12025550102");
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Informe o número Twilio autorizado",
    );
    await userEvent.clear(number);
    await userEvent.type(number, sender);
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Canal indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    );
    await expect(await canvas.findByText("Remetente vinculado")).toBeVisible();
    await expect(canvas.getByText("Número Twilio " + sender)).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Abrir caixa de WhatsApp" }),
    ).toHaveAttribute("href", "/agenda");
    await userEvent.click(
      canvas.getByRole("button", { name: "Pausar WhatsApp" }),
    );
    await expect(await canvas.findByText("Canal pausado")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Reativar WhatsApp" }),
    );
    await expect(await canvas.findByText("Remetente vinculado")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Desvincular remetente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Falha ao desvincular.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Desvincular remetente" }),
    );
    await expect(
      await canvas.findByText("Nenhum remetente vinculado"),
    ).toBeVisible();
    await expect(canvas.queryByText(sender, { exact: false })).toBeNull();
    await expect(
      canvas.getByRole("textbox", { name: "Número Twilio com código do país" }),
    ).toHaveValue("");
    await expect(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    ).toBeEnabled();
  },
});

export const SemVinculoEmLeitura = meta.story({
  render: () => <DemoWhatsApp editable={false} />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json({ sender: null, enabled: false, linked: false }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhum remetente vinculado"),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("textbox", {
        name: "Número Twilio com código do país",
      }),
    ).toBeNull();
  },
});

export const SomenteLeitura = meta.story({
  render: () => <DemoWhatsApp editable={false} />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json({ sender, enabled: true, linked: true }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Remetente vinculado")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Pausar WhatsApp" }),
    ).toBeNull();
  },
});

export const SemConcessao = meta.story({
  render: () => <DemoWhatsApp editable />,
  beforeEach: ({ msw }) => {
    msw.use(http.get(endpoint, () => new HttpResponse(null, { status: 404 })));
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.queryByRole("heading", { name: "WhatsApp da demonstração" }),
      ).not.toBeInTheDocument(),
    );
  },
});

export const VinculoComCortesia = meta.story({
  render: () => <DemoWhatsApp editable complimentary />,
  beforeEach: ({ msw }) => {
    let linked = false;
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json({
          sender: linked ? sender : null,
          enabled: linked,
          linked,
        }),
      ),
      http.put(endpoint, async ({ request }) => {
        await expect(await request.json()).toEqual({ sender, enabled: true });
        linked = true;
        return HttpResponse.json({ sender, enabled: true, linked });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: /^WhatsApp$/ }),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("form", { name: "Vincular remetente" }),
    ).toBeVisible();
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Número Twilio com código do país" }),
      sender,
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    );
    await expect(await canvas.findByText("Remetente vinculado")).toBeVisible();
  },
});

export const CupomBloqueiaAtivacao = meta.story({
  render: () => <DemoWhatsApp editable complimentary />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json({ sender: null, enabled: false, linked: false }),
      ),
      http.put(endpoint, () =>
        HttpResponse.json(
          {
            code: "billing_upgrade_required",
            title: "Assine para vincular o remetente.",
          },
          { status: 409 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", {
        name: "Número Twilio com código do país",
      }),
      sender,
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    );
    await expect(
      await canvas.findByRole("link", { name: "Ver planos e assinatura" }),
    ).toHaveAttribute("href", "/painel#assinatura");
  },
});
