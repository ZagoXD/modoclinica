import { delay, http, HttpResponse } from "msw";
import { useState } from "react";
import { expect, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { useResource } from "./use-resource";

function Consulta({
  inicial,
  corpo,
}: {
  inicial: string | null;
  corpo?: object;
}) {
  const [path, setPath] = useState(inicial);
  const { data, error, pending } = useResource<{ name: string }>(path, corpo);
  return (
    <div>
      <p data-testid="estado">
        {pending
          ? "carregando"
          : error
            ? "erro: " + error.message
            : data
              ? data.name
              : "ocioso"}
      </p>
      <button onClick={() => setPath("/units/unit-norte")}>
        Trocar consulta
      </button>
    </div>
  );
}

const meta = preview.meta({ title: "API/useResource", component: Consulta });

const corpoRecebido: { value?: unknown } = {};
export const ConsultaComCorpo = meta.story({
  name: "CP-04 consulta com corpo usa POST e devolve o resultado",
  args: { inicial: "/schedule/slots", corpo: { date: "2026-03-10" } },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/schedule/slots", async ({ request }) => {
        corpoRecebido.value = await request.json();
        return HttpResponse.json({ name: "Horários de 10/03" });
      }),
    );
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByTestId("estado")).toHaveTextContent(
        "Horários de 10/03",
      ),
    );
    await expect(corpoRecebido.value).toEqual({ date: "2026-03-10" });
  },
});

export const SemCaminho = meta.story({
  name: "CP-04 sem caminho não consulta a API",
  args: { inicial: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("estado")).toHaveTextContent("ocioso");
  },
});

export const TrocaDeConsulta = meta.story({
  name: "CP-04 troca de consulta descarta a resposta anterior",
  args: { inicial: "/units/unit-centro" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units/unit-centro", async () => {
        await delay(400);
        return HttpResponse.json({ name: "Unidade Centro" });
      }),
      http.get("/api/v1/units/unit-norte", () =>
        HttpResponse.json({ name: "Unidade Norte" }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("estado")).toHaveTextContent("carregando");
    await userEvent.click(
      canvas.getByRole("button", { name: "Trocar consulta" }),
    );
    await waitFor(() =>
      expect(canvas.getByTestId("estado")).toHaveTextContent("Unidade Norte"),
    );
    await delay(500);
    await expect(canvas.getByTestId("estado")).toHaveTextContent(
      "Unidade Norte",
    );
  },
});

export const FalhaNaConsulta = meta.story({
  name: "CP-04 falha na consulta expõe o erro da API",
  args: { inicial: "/units/unit-centro" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units/unit-centro", () =>
        HttpResponse.json(
          { title: "Unidade não encontrada." },
          { status: 404 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByTestId("estado")).toHaveTextContent(
        "erro: Unidade não encontrada.",
      ),
    );
  },
});
