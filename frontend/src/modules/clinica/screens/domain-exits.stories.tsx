import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DomainExits } from "./domain-exits";

const meta = preview.meta({ title: "Módulos/Saída de Domínio" });
const root = "/api/v1/clinic/site/exits";
const hostname = "clinica-exemplo.example.test";
const requestedAt = "2026-12-06T15:30:00Z";

export const RetentaEncerramento = meta.story({
  render: () => <DomainExits hostname={hostname} onRequested={() => {}} />,
  beforeEach: ({ msw }) => {
    let id = "";
    let pending: object[] = [];
    msw.use(
      http.get(root, () => HttpResponse.json(pending)),
      http.post(root, async ({ request }) => {
        const envelope = (await request.json()) as { id: string; kind: string };
        if (envelope.kind !== "closure" || (id && id !== envelope.id)) {
          return HttpResponse.json(
            { title: "Pedido inválido." },
            { status: 422 },
          );
        }
        if (!id) {
          id = envelope.id;
          return HttpResponse.json(
            { title: "Falha ao enviar pedido." },
            { status: 503 },
          );
        }
        pending = [{ ...envelope, hostname, requestedAt, completedAt: null }];
        return HttpResponse.json(pending[0]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/o site deixa de responder/),
    ).toBeVisible();
    await userEvent.selectOptions(
      await canvas.findByLabelText("Tipo de pedido"),
      "closure",
    );
    const submit = canvas.getByRole("button", {
      name: "Pausar site e solicitar saída",
    });
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Falha ao enviar pedido.",
    );
    await userEvent.click(submit);
    await expect(
      await canvas.findByText("Pedido enviado à operação."),
    ).toBeVisible();
    await expect(
      await canvas.findByText(/Encerramento de .* · Aguardando operação/),
    ).toBeVisible();
    await expect(submit).not.toBeInTheDocument();
  },
});

export const ConsultaTransferenciaConcluida = meta.story({
  render: () => <DomainExits hostname={null} onRequested={() => {}} />,
  beforeEach: ({ msw }) => {
    let attempts = 0;
    msw.use(
      http.get(root, () =>
        ++attempts === 1
          ? HttpResponse.json(
              { title: "Falha ao consultar pedidos." },
              { status: 503 },
            )
          : HttpResponse.json([
              {
                id: "transferencia-sintetica",
                kind: "transfer",
                hostname,
                requestedAt,
                completedAt: "2026-12-07T15:30:00Z",
              },
            ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Falha ao consultar pedidos.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar pedidos" }),
    );
    await expect(
      await canvas.findByText(/Transferência de .* · Concluído/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Pausar site e solicitar saída" }),
    ).toBeNull();
  },
});
