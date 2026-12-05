import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { UnitHours } from "./unit-hours";
import type { Unit } from "@/shared/api";
const base = "/api/v1/units/unidade-qa";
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
  args: { unit, editable: true },
  beforeEach: ({ msw }) => {
    const weekly = new Map([[1, { opens: 480, closes: 720 }]]);
    const exceptions = new Map<
      string,
      { opens: number | null; closes: number | null }
    >([["2099-12-25", { opens: null, closes: null }]]);
    msw.use(
      http.get(`${base}/hours`, () =>
        HttpResponse.json({
          weekly: Array.from(weekly, ([weekday, hours]) => ({
            weekday,
            ...hours,
          })),
          exceptions: Array.from(exceptions, ([day, hours]) => ({
            day,
            ...hours,
          })),
        }),
      ),
      http.put(`${base}/hours/:weekday`, async ({ request, params }) => {
        const times = (await request.json()) as {
          opens: number;
          closes: number;
        };
        if (times.opens >= times.closes)
          return HttpResponse.json(
            { title: "O fechamento deve ser após a abertura." },
            { status: 400 },
          );
        weekly.set(Number(params.weekday), times);
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(`${base}/exceptions/:day`, async ({ request, params }) => {
        exceptions.set(
          String(params.day),
          (await request.json()) as {
            opens: number | null;
            closes: number | null;
          },
        );
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(`${base}/exceptions/:day`, ({ params }) => {
        exceptions.delete(String(params.day));
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
});

export const HorarioComFeriado = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/08:00 – 12:00/)).toBeVisible();
    await expect(canvas.getByText(/^2099-12-25 · Fechado/)).toBeVisible();
  },
});

export const EditarExpediente = meta.story({
  play: async ({ canvas }) => {
    const weekly = within(
      canvas.getByRole("form", { name: "Expediente semanal" }),
    );
    await userEvent.selectOptions(weekly.getByLabelText("Dia da semana"), "1");
    await userEvent.type(weekly.getByLabelText("Abre"), "09:00");
    await userEvent.type(weekly.getByLabelText("Fecha"), "13:00");
    await userEvent.click(
      weekly.getByRole("button", { name: "Salvar expediente" }),
    );
    await expect(await canvas.findByText(/09:00 – 13:00/)).toBeVisible();
  },
});

export const UnidadeSemExpediente = meta.story({
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(`${base}/hours`, () =>
        HttpResponse.json({ weekly: [], exceptions: [] }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem expediente semanal."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Salvar expediente" }),
    ).toBeNull();
  },
});
