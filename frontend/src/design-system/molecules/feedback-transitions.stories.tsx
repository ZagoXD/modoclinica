import { useState } from "react";
import { expect, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "../atoms";
import { Alert, EmptyState, Items, SkeletonText } from "./index";

const meta = preview.meta({ title: "Moléculas/Transições de feedback" });

function CarregarLista() {
  const [state, setState] = useState<"erro" | "espera" | "vazio" | "dados">(
    "erro",
  );
  return (
    <section aria-label="Ficha do dia">
      {state === "erro" ? (
        <Alert
          tone="danger"
          actions={
            <Button onClick={() => setState("espera")}>Tentar novamente</Button>
          }
        >
          Falha temporária simulada.
        </Alert>
      ) : null}
      {state === "espera" ? (
        <>
          <SkeletonText label="Buscando registros" />
          <Button onClick={() => setState("vazio")}>
            Concluir consulta simulada
          </Button>
        </>
      ) : null}
      {state === "vazio" ? (
        <EmptyState
          title="Ficha vazia"
          action={
            <Button onClick={() => setState("dados")}>
              Adicionar registro
            </Button>
          }
        >
          Cadastre um item para começar.
        </EmptyState>
      ) : null}
      <Items items={state === "dados" ? ["Avaliação", "Retorno"] : undefined}>
        {(rows) => (
          <ul>
            {rows.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        )}
      </Items>
    </section>
  );
}

export const RecuperarLista = meta.story({
  name: "Falha simulada, nova tentativa, espera, vazio e lista preenchida",
  render: () => <CarregarLista />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Falha temporária simulada.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar novamente" }),
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(canvas.getAllByRole("status")).toHaveLength(1);
    await userEvent.click(
      canvas.getByRole("button", { name: "Concluir consulta simulada" }),
    );
    await expect(canvas.getByText("Ficha vazia")).toBeVisible();
    await expect(canvas.queryByRole("status")).toBeNull();
    await userEvent.tab();
    await expect(
      canvas.getByRole("button", { name: "Adicionar registro" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.queryByText("Ficha vazia")).toBeNull();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2);
  },
});
