import { http, HttpResponse } from "msw";
import { expect, fireEvent, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { LineRegulatory } from "./line-regulatory";

const meta = preview.meta({ title: "Módulos/Documentação da linha" });
const path = "/api/v1/clinic/whatsapp/line-orders/linha/regulatory";
const state = (value: string, enabled = true) => ({
  enabled,
  state: value,
  validUntil: null,
});

export const EnvioVoltaDaFalhaEConfirma = meta.story({
  render: () => <LineRegulatory orderId="linha" />,
  beforeEach: ({ msw }) => {
    let live = "awaiting_documents";
    let attempts = 0;
    msw.use(
      http.get(path, () => HttpResponse.json(state(live))),
      http.get(path + "/requirements", () =>
        HttpResponse.json([
          {
            key: "business",
            label: "Prova empresarial",
            options: [
              {
                type: "business_registration",
                label: "Registro empresarial",
                fields: [],
              },
            ],
          },
        ]),
      ),
      http.post(path, async ({ request }) => {
        const form = await request.formData();
        await expect(form.get("consent")).toBe("1");
        await expect((form.get("document0") as File).type).toBe(
          "application/pdf",
        );
        if (++attempts === 1) {
          return HttpResponse.json(
            { code: "billing_upgrade_required", title: "Assine para enviar." },
            { status: 409 },
          );
        }
        live = "checking";
        return HttpResponse.json(state(live));
      }),
      http.post(path + "/refresh", () => {
        live = "approved";
        return HttpResponse.json(state(live));
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Preparar documentos da clínica",
      }),
    );
    const form = await canvas.findByRole<HTMLFormElement>("form", {
      name: "Enviar documentos do titular",
    });
    for (const [name, value] of Object.entries({
      "Razão social": "Clínica sintética",
      CNPJ: "11222333000181",
      "E-mail para contato": "clinica@example.test",
      "Endereço completo": "Rua A, 1",
      Cidade: "Ribeirão Preto",
      UF: "SP",
      CEP: "14000000",
    })) {
      await userEvent.type(canvas.getByRole("textbox", { name }), value);
    }
    await userEvent.selectOptions(
      canvas.getByRole("combobox", { name: "Tipo de comprovante 1" }),
      "business_registration",
    );
    await userEvent.upload(
      canvas.getByLabelText("Arquivo 1"),
      new File(["%PDF-synthetic"], "teste.pdf", { type: "application/pdf" }),
    );
    await userEvent.click(canvas.getByRole("checkbox"));
    await expect(new FormData(form).get("consent")).toBe("1");
    fireEvent.submit(form);
    await expect(
      await canvas.findByRole("link", { name: "Ver planos e assinatura" }),
    ).toHaveAttribute("href", "/painel#assinatura");
    fireEvent.submit(form);
    await expect(
      await canvas.findByText("Em análise pela Twilio"),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Consultar análise da Twilio" }),
    );
    await expect(
      await canvas.findByText("Documentação aprovada pela Twilio"),
    ).toBeVisible();
  },
});

export const RequisitosECadastroIndisponiveis = meta.story({
  render: () => <LineRegulatory orderId="linha" />,
  beforeEach: ({ msw }) => {
    let loaded = false;
    let requirements = false;
    msw.use(
      http.get(path, () => {
        if (!loaded) {
          loaded = true;
          return HttpResponse.json(
            { title: "Falha ao consultar." },
            { status: 503 },
          );
        }
        return HttpResponse.json(state("rejected", !requirements));
      }),
      http.get(path + "/requirements", () => {
        if (!requirements) {
          requirements = true;
          return HttpResponse.json(
            { title: "Requisitos indisponíveis." },
            { status: 503 },
          );
        }
        return HttpResponse.json([]);
      }),
      http.post(path, () => HttpResponse.json(state("review", false))),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Recarregar documentação" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Preparar documentos da clínica",
      }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Recarregar requisitos" }),
    );
    await expect(
      await canvas.findByRole("form", { name: "Enviar documentos do titular" }),
    ).toBeVisible();
  },
});

export const IndisponivelParaClinica = meta.story({
  render: () => <LineRegulatory orderId="linha" />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(path, () =>
        HttpResponse.json(state("awaiting_documents", false)),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/ainda precisa habilitar/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Preparar documentos da clínica" }),
    ).not.toBeInTheDocument();
  },
});
