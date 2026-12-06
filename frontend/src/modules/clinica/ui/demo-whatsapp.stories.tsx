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
        return HttpResponse.json({ sender, enabled, linked });
      }),
      http.put(endpoint, async ({ request }) => {
        const input = await request.json();
        await expect(input).toEqual({ enabled: !enabled });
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
    await expect(
      canvas.getByText("Número Twilio autorizado " + sender),
    ).toBeVisible();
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
    await expect(
      canvas.getByRole("button", { name: "Vincular remetente" }),
    ).toBeEnabled();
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
