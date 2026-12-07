import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WhatsAppPreferences } from "./whatsapp-preferences";

const meta = preview.meta({
  title: "Módulos/Notificações por WhatsApp",
  component: WhatsAppPreferences,
});
const path = "/api/v1/clinic/whatsapp/preferences";

export const DesativaELidaComFalha = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let disabledKinds: string[] = [];
    let fail = true;
    msw.use(
      http.get(path, () => HttpResponse.json({ disabledKinds })),
      http.put(path, async ({ request }) => {
        const input = await request.json();
        await expect(input).toEqual({ disabledKinds: ["reminder"] });
        if (fail) {
          fail = false;
          return HttpResponse.json(
            { title: "Avisos indisponíveis." },
            { status: 503 },
          );
        }
        disabledKinds = ["reminder"];
        return HttpResponse.json({ disabledKinds });
      }),
    );
  },
  play: async ({ canvas }) => {
    const reminder = await canvas.findByRole("checkbox", {
      name: "Lembrete de agendamento",
    });
    await expect(reminder).toBeChecked();
    await userEvent.click(reminder);
    const save = canvas.getByRole("button", { name: "Salvar notificações" });
    await userEvent.click(save);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Avisos indisponíveis.",
    );
    await userEvent.click(save);
    await expect(await canvas.findByText("Notificações salvas.")).toBeVisible();
    await expect(
      await canvas.findByRole("checkbox", { name: "Lembrete de agendamento" }),
    ).not.toBeChecked();
  },
});

export const SomenteLeitura = meta.story({
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(path, () =>
        HttpResponse.json({ disabledKinds: ["cancellation"] }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("checkbox", { name: "Aviso de cancelamento" }),
    ).toBeDisabled();
    await expect(
      canvas.queryByRole("button", { name: "Salvar notificações" }),
    ).toBeNull();
  },
});

export const RecuperaConsulta = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let fail = true;
    msw.use(
      http.get(path, () => {
        if (fail) {
          fail = false;
          return HttpResponse.json(
            { title: "Consulta indisponível." },
            { status: 503 },
          );
        }
        return HttpResponse.json({ disabledKinds: [] });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Consulta indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar notificações" }),
    );
    await expect(
      await canvas.findByRole("checkbox", {
        name: "Comprovante de agendamento",
      }),
    ).toBeChecked();
  },
});
