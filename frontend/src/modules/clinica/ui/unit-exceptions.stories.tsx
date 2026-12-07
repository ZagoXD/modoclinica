import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Unit } from "@/shared/api";
import { useUnitCalendar } from "../api/clinic";
import { formatDay, today } from "../model/unit";
import { UnitExceptions } from "./unit-exceptions";

const unit: Unit = {
  id: "unidade-qa",
  code: "QA",
  name: "Unidade Centro",
  address: "Rua QA",
  city: "São Paulo",
  uf: "SP",
  postalCode: null,
  phone: null,
  active: true,
};
const hours = "/api/v1/units/" + unit.id + "/hours";
const exceptions = "/api/v1/units/" + unit.id + "/exceptions/";
type Exception = { day: string; opens: number | null; closes: number | null };
const body = () => within(document.body);
let requests = 0;

/** O calendário vem da API, como na página da unidade, e recarrega a cada mudança. */
function Harness({ editable }: { editable: boolean }) {
  const calendar = useUnitCalendar("/units/" + unit.id);
  return (
    <UnitExceptions
      unit={unit}
      calendar={calendar.data}
      editable={editable}
      onChanged={calendar.reload}
    />
  );
}

function calendar(rows: Exception[]) {
  return http.get(hours, () =>
    HttpResponse.json({ weekly: [], exceptions: rows }),
  );
}

const meta = preview.meta({
  title: "Componentes de domínio/Clínica/Exceções da unidade",
  component: Harness,
  render: (args) => <Harness {...args} />,
  args: { editable: true },
  beforeEach: () => {
    requests = 0;
  },
});

export const ProximasEPassadas = meta.story({
  name: "EQ-08 exceções futuras em leitura e aviso das passadas",
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      calendar([
        { day: "2020-01-01", opens: null, closes: null },
        { day: "2020-02-01", opens: 480, closes: 720 },
        { day: "2099-12-25", opens: null, closes: null },
        { day: "2099-12-31", opens: 480, closes: 720 },
      ]),
    );
  },
  play: async ({ canvas }) => {
    const items = within(await canvas.findByRole("list")).getAllByRole(
      "listitem",
    );
    await expect(items).toHaveLength(2);
    await expect(items[0]).toHaveTextContent(formatDay("2099-12-25"));
    await expect(items[0]).toHaveTextContent("Fechada");
    await expect(items[1]).toHaveTextContent(formatDay("2099-12-31"));
    await expect(items[1]).toHaveTextContent("08:00 – 12:00");
    await expect(
      canvas.getByText("2 exceções anteriores a hoje não aparecem na lista."),
    ).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
});

export const SomentePassada = meta.story({
  name: "EQ-08 sem exceções futuras e uma anterior a hoje",
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(calendar([{ day: "2020-01-01", opens: null, closes: null }]));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhuma exceção pela frente."),
    ).toBeVisible();
    await expect(
      canvas.getByText("1 exceção anterior a hoje não aparece na lista."),
    ).toBeVisible();
  },
});

export const AdicionaComHorario = meta.story({
  name: "EQ-08 adiciona horário reduzido com validação, falha e nova tentativa",
  beforeEach: ({ msw }) => {
    let rows: Exception[] = [];
    msw.use(
      http.get(hours, () =>
        HttpResponse.json({ weekly: [], exceptions: rows }),
      ),
      http.put(exceptions + "2099-12-24", async ({ request }) => {
        await expect(await request.json()).toEqual({ opens: 720, closes: 840 });
        if (++requests === 1)
          return HttpResponse.json(
            { title: "Exceção indisponível no momento." },
            { status: 503 },
          );
        rows = [{ day: "2099-12-24", opens: 720, closes: 840 }];
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhuma exceção pela frente."),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar exceção" }),
    );
    const dialog = within(
      await canvas.findByRole("dialog", { name: "Adicionar exceção" }),
    );
    await expect(
      dialog.getByText(/Para Unidade Centro\. Se a data já tiver uma exceção/),
    ).toBeInTheDocument();
    const date = dialog.getByLabelText("Data");
    await expect(date).toHaveAttribute("min", today());
    await userEvent.type(date, "2099-12-24");
    await userEvent.click(
      dialog.getByRole("checkbox", { name: "Fechada o dia todo" }),
    );
    const opens = dialog.getByLabelText("Abre");
    const closes = dialog.getByLabelText("Fecha");
    await userEvent.clear(opens);
    await userEvent.type(opens, "12:00");
    await userEvent.clear(closes);
    await userEvent.type(closes, "10:00");
    const submit = dialog.getByRole("button", { name: "Adicionar exceção" });
    await userEvent.click(submit);
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "O fechamento deve ser depois da abertura.",
    );
    await expect(requests).toBe(0);
    await userEvent.clear(closes);
    await userEvent.type(closes, "14:00");
    await userEvent.click(submit);
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Exceção indisponível no momento.",
    );
    await userEvent.click(submit);
    await expect(
      await body().findByText("Exceção adicionada."),
    ).toBeInTheDocument();
    const item = await canvas.findByRole("listitem");
    await expect(item).toHaveTextContent(formatDay("2099-12-24"));
    await expect(item).toHaveTextContent("12:00 – 14:00");
    await expect(requests).toBe(2);
  },
});

export const RemoveComFalha = meta.story({
  name: "EQ-09 remove exceção com falha e nova tentativa",
  beforeEach: ({ msw }) => {
    let rows: Exception[] = [{ day: "2099-12-25", opens: null, closes: null }];
    msw.use(
      http.get(hours, () =>
        HttpResponse.json({ weekly: [], exceptions: rows }),
      ),
      http.delete(exceptions + "2099-12-25", () => {
        if (++requests === 1)
          return HttpResponse.json(
            { title: "Não foi possível remover a exceção." },
            { status: 503 },
          );
        rows = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const remove = await canvas.findByRole("button", {
      name: "Remover exceção de " + formatDay("2099-12-25"),
    });
    await userEvent.click(remove);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não foi possível remover a exceção.",
    );
    await waitFor(() => expect(remove).toBeEnabled());
    await userEvent.click(remove);
    await expect(
      await body().findByText("Exceção removida."),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByText("Nenhuma exceção pela frente."),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
    // Fechar o cadastro sem preencher não grava nada.
    const add = canvas.getByRole("button", { name: "Adicionar exceção" });
    await userEvent.click(add);
    const dialog = within(
      await canvas.findByRole("dialog", { name: "Adicionar exceção" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(add).toHaveFocus());
    await expect(requests).toBe(2);
  },
});
