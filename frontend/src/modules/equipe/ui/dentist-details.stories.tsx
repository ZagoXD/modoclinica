import { http, HttpResponse } from "msw";
import { expect, fn, within } from "storybook/test";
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
    const hours: ApiSchema<"DentistDetail">["hours"] = [
      {
        unitId: "unidade-qa",
        weekday: 2,
        opens: 480,
        closes: 720,
        step: 30,
        breakStart: null,
        breakEnd: null,
      },
    ];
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
      http.post(`${path}/invite`, () =>
        HttpResponse.json({ id: "convite-qa" }, { status: 201 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    const center = within(
      await canvas.findByRole("region", {
        name: "Expediente em Unidade Centro",
      }),
    );
    await expect(
      center.getByRole("heading", { name: /Unidade Centro\s*Sala 2/ }),
    ).toBeVisible();
    await expect(center.getByText("08:00 – 12:00")).toBeVisible();
    // O expediente se edita na página da unidade, não na ficha.
    await expect(
      center.getByRole("link", { name: "Editar na unidade" }),
    ).toHaveAttribute("href", "/configuracoes/unidades/unidade-qa");
    await expect(
      canvas.queryByRole("button", { name: /Salvar horário/ }),
    ).toBeNull();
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
      await canvas.findByText(
        "Vincule uma unidade para definir onde e quando o dentista atende.",
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Salvar dentista" }),
    ).toBeNull();
  },
});
