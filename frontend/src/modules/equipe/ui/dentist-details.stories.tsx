import { http, HttpResponse } from "msw";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DentistDetails } from "./dentist-details";
import type { ApiSchema } from "@/shared/api";

const row: ApiSchema<"Dentist"> = {
  id: "dentista-qa",
  name: "Dentista QA",
  state: "active",
  email: "dentista@example.test",
  cro: "123",
  croUf: "SP",
  phone: null,
  bufferBefore: 0,
  bufferAfter: 0,
};
const path = "/api/v1/dentists/" + row.id;

const meta = preview.meta({
  title: "Componentes de domínio/Equipe/Ficha do dentista",
  component: DentistDetails,
});

export const ComUnidade = meta.story({
  args: { row, editable: true, reload: fn() },
  beforeEach: ({ msw }) => {
    let dentist = row;
    let units = [{ unitId: "unidade-qa", room: "Sala 2" }];
    let hours: ApiSchema<"DentistDetail">["hours"] = [];
    msw.use(
      http.get(path, () =>
        HttpResponse.json({
          dentist,
          units,
          hours,
          specialties: [],
        }),
      ),
      http.get("/api/v1/units", () =>
        HttpResponse.json([
          { id: "unidade-qa", name: "Unidade Centro", active: true },
        ]),
      ),
      http.get("/api/v1/specialties", () => HttpResponse.json([])),
      http.put(path, async ({ request }) => {
        const { name, state, email } = (await request.json()) as typeof row;
        dentist = { ...dentist, name, state, email };
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(`${path}/units/:id`, async ({ request, params }) => {
        const { room } = (await request.json()) as { room: string };
        units = [{ unitId: String(params.id), room }];
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(
        `${path}/units/:id/hours/:weekday`,
        async ({ request, params }) => {
          const input = (await request.json()) as {
            opens: number;
            closes: number;
            step: number;
          };
          hours = [
            {
              ...input,
              unitId: String(params.id),
              weekday: Number(params.weekday),
              breakStart: null,
              breakEnd: null,
            },
          ];
          return new HttpResponse(null, { status: 204 });
        },
      ),
      http.put(`${path}/units/:id/hours`, async ({ request, params }) => {
        const week = (await request.json()) as ApiSchema<"DentistWeekInput">;
        hours = (week.days ?? []).map((day) => ({
          ...day,
          unitId: String(params.id),
          step: week.step,
          breakStart: day.breakStart ?? null,
          breakEnd: day.breakEnd ?? null,
        }));
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`${path}/invite`, () =>
        HttpResponse.json({ id: "convite-qa" }, { status: 201 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Unidade Centro.*Sala 2/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Salvar dentista" }),
    ).toBeVisible();
  },
});

export const SemVinculosEmLeitura = meta.story({
  args: { row: { ...row, state: "draft" }, editable: false, reload: fn() },
  beforeEach: ({ args, msw }) => {
    msw.use(
      http.get(path, () =>
        HttpResponse.json({
          dentist: args.row,
          units: [],
          hours: [],
          specialties: [],
        }),
      ),
      http.get("/api/v1/units", () => HttpResponse.json([])),
      http.get("/api/v1/specialties", () => HttpResponse.json([])),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem unidades vinculadas."),
    ).toBeVisible();
    await expect(canvas.getByText("Sem expediente.")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Salvar dentista" }),
    ).toBeNull();
  },
});
