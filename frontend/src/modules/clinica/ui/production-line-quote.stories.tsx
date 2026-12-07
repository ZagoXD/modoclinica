import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProductionLineQuote } from "./production-line-quote";

const meta = preview.meta({
  title: "Módulos/Cotação Twilio",
  component: ProductionLineQuote,
});

export const ConsultaECorrigeDDD = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(
        "/api/v1/clinic/whatsapp/production-lines/quote",
        ({ request }) =>
          new URL(request.url).searchParams.get("area") === "16"
            ? HttpResponse.json({
                number: "+551640002001",
                monthly: 4.25,
                currency: "USD",
              })
            : HttpResponse.json(
                { title: "Sem linhas locais." },
                { status: 409 },
              ),
      ),
    );
  },
  play: async ({ canvas }) => {
    const area = canvas.getByRole("textbox", { name: "DDD da linha" });
    const quote = canvas.getByRole("button", {
      name: "Consultar cotação na Twilio",
    });
    await userEvent.type(area, "11");
    await userEvent.click(quote);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Sem linhas locais.",
    );
    await userEvent.clear(area);
    await userEvent.type(area, "16");
    await userEvent.click(quote);
    await expect(await canvas.findByText(/551640002001/)).toHaveTextContent(
      "4,25",
    );
    await expect(canvas.getByText(/depende da revisão/)).toBeVisible();
  },
});

export const AcessoEncerrado = meta.story({
  args: { editable: false },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Consultar cotação na Twilio" }),
    ).toBeDisabled();
  },
});
