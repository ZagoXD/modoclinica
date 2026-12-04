import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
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
            code: "clinica",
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
