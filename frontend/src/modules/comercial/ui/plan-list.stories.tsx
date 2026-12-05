import { delay, http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { PlanList } from "./plan-list";

const meta = preview.meta({
  title: "Componentes de domínio/Site/Planos",
  component: PlanList,
});

export const Disponiveis = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/plans", () =>
        HttpResponse.json([
          {
            code: "solo",
            name: "Solo",
            monthlyBrl: 79,
            dentists: 1,
            units: 1,
            logins: 2,
          },
          {
            code: "clinic",
            name: "Clínica",
            monthlyBrl: 149,
            dentists: 5,
            units: 2,
            logins: 8,
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Solo" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: /^Clínica$/ }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Tenho interesse no plano Clínica" }),
    ).toHaveAttribute("href", "#interesse");
  },
});
export const SemPlanos = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/plans", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhum plano disponível no momento."),
    ).toBeVisible();
  },
});

export const ConsultandoPlanos = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/plans", async () => {
        await delay("infinite");
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("status", { name: "Carregando…" }),
    ).toBeVisible();
    await expect(
      canvas.queryByText("Nenhum plano disponível no momento."),
    ).toBeNull();
  },
});

export const FalhaSimulada = meta.story({
  beforeEach: ({ msw }) => {
    let succeeded = false;
    msw.use(
      http.get("/api/v1/plans", () => {
        if (succeeded) return HttpResponse.json([]);
        succeeded = true;
        return HttpResponse.json(
          { title: "Planos indisponíveis." },
          { status: 503 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Planos indisponíveis.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar novamente" }),
    );
    await expect(
      await canvas.findByText("Nenhum plano disponível no momento."),
    ).toBeVisible();
  },
});
