import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { UnitHours } from "./unit-hours";
import type { Unit } from "@/shared/api";
const unit: Unit = {
  id: "unidade-qa",
  code: "CENTRO",
  name: "Unidade Centro",
  address: "Rua de exemplo",
  city: "São Paulo",
  uf: "SP",
  postalCode: null,
  phone: null,
  active: true,
};

const meta = preview.meta({
  title: "Componentes de domínio/Clínica/Expediente da unidade",
  component: UnitHours,
});

export const HorarioComFeriado = meta.story({
  args: { unit, editable: true },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units/unidade-qa/hours", () =>
        HttpResponse.json({
          weekly: [{ weekday: 1, opens: 480, closes: 720 }],
          exceptions: [{ day: "2099-12-25", opens: null, closes: null }],
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/08:00 – 12:00/)).toBeVisible();
    await expect(canvas.getByText(/^2099-12-25 · Fechado/)).toBeVisible();
  },
});
