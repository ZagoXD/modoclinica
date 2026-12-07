import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Plan } from "@/shared/api";
import { Commercial } from "./commercial";

const meta = preview.meta({ title: "Módulos/Site", component: Commercial });
const plan: Plan = {
  code: "solo",
  name: "Solo",
  monthlyBrl: 79,
  dentists: 1,
  logins: 2,
  units: 1,
};

export const CaptacaoPausada = meta.story({
  name: "UI-01 homologação com cadastro de interesse fechado",
  args: { interestEnabled: false },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/plans", () => HttpResponse.json([plan])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Solo" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Conheça o piloto" }),
    ).toHaveAttribute("href", "#interesse");
    await expect(
      canvas.getByRole("heading", { name: "Homologação em andamento" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("textbox", { name: "E-mail" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Enviar interesse" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("link", { name: "Tenho interesse no plano Solo" }),
    ).not.toBeInTheDocument();
  },
});

export const Piloto = meta.story({
  name: "UI-01 preços simulados e envio de interesse",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/plans", async () => {
        await delay(100);
        return HttpResponse.json([plan]);
      }),
      http.post("/api/v1/interests", async ({ request }) => {
        await expect(await request.json()).toEqual({
          name: "Recepção QA",
          clinic: "Clínica fictícia",
          email: "teste@example.test",
        });
        return HttpResponse.json({ protocol: "protocolo-qa" }, { status: 201 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Gestão para clínicas odontológicas",
    );
    await expect(
      canvas.getByRole("link", { name: "Ver planos" }),
    ).toHaveAttribute("href", "#planos");
    await expect(
      canvas.getByRole("link", { name: /^Tenho interesse$/ }),
    ).toHaveClass("btn-primary");
    await expect(canvas.getByText("Exemplo ilustrativo")).toBeVisible();
    await userEvent.click(canvas.getByText("Quem agenda a consulta?"));
    await expect(
      canvas.getByText(/A recepção registra a consulta/),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("heading", { name: "Solo" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /checkout|pagar/i }),
    ).toBeNull();
    await userEvent.type(canvas.getByLabelText("Seu nome"), "Recepção QA");
    await userEvent.type(
      canvas.getByRole("textbox", { name: /^Clínica$/ }),
      "Clínica fictícia",
    );
    await userEvent.type(canvas.getByLabelText("E-mail"), "teste@example.test");
    await userEvent.click(
      canvas.getByRole("button", { name: "Enviar interesse" }),
    );
    await waitFor(() =>
      expect(canvas.getByRole("status")).toHaveTextContent("protocolo-qa"),
    );
    await expect(canvas.getByLabelText("Seu nome")).toHaveValue("");
  },
});

export const SemPlanos = meta.story({
  name: "UI-01 falha temporária e catálogo vazio",
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    let first = true;
    msw.use(
      http.get("/api/v1/plans", () => {
        if (first) {
          first = false;
          return HttpResponse.json(
            { title: "Planos indisponíveis" },
            { status: 503 },
          );
        }
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Planos indisponíveis",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar novamente" }),
    );
    await expect(
      await canvas.findByText("Nenhum plano disponível no momento."),
    ).toBeVisible();
  },
});

export const InteresseComNovaTentativa = meta.story({
  name: "CM-04 erro simulado no interesse preserva os dados para reenviar",
  beforeEach: ({ msw }) => {
    let failed = false;
    msw.use(
      http.get("/api/v1/plans", () => HttpResponse.json([plan])),
      http.post("/api/v1/interests", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          email: "interesse@example.test",
        });
        if (failed)
          return HttpResponse.json(
            { protocol: "interesse-qa" },
            { status: 201 },
          );
        failed = true;
        return HttpResponse.json(
          { title: "Envio de interesse indisponível." },
          { status: 503 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    const name = canvas.getByLabelText("Seu nome");
    const submit = canvas.getByRole("button", { name: "Enviar interesse" });
    await userEvent.type(name, "Recepção QA");
    await userEvent.type(
      canvas.getByRole("textbox", { name: /^Clínica$/ }),
      "Clínica QA",
    );
    await userEvent.type(
      canvas.getByLabelText("E-mail"),
      "interesse@example.test",
    );
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Envio de interesse indisponível.",
    );
    await expect(name).toHaveValue("Recepção QA");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "interesse-qa",
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});
