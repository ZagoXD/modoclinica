import { http, HttpResponse } from "msw";
import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProtocolActions } from "./protocol-actions";
import type { Protocol } from "../model/protocols";
const request: Protocol = {
  id: "protocolo-qa",
  kind: "access",
  status: "open",
  resolution: null,
  createdAt: "2026-03-10T12:00:00Z",
};
const base = `/api/v1/privacy/requests/${request.id}`;

const meta = preview.meta({
  title: "Componentes de domínio/Privacidade/Ações do protocolo",
  component: ProtocolActions,
  beforeEach: ({ msw }) => {
    let prepared = false;
    msw.use(
      http.post(
        `${base}/verify`,
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.post(
        `${base}/resolve`,
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.post(`${base}/export`, () => {
        prepared = true;
        return HttpResponse.json({ expiresAt: "2099-03-10T12:00:00Z" });
      }),
      http.post(`${base}/download`, () => {
        if (!prepared)
          return HttpResponse.json(
            { title: "Exportação indisponível." },
            { status: 404 },
          );
        prepared = false;
        return HttpResponse.json({ protocol: request.id, subjects: [] });
      }),
    );
  },
});

export const AguardandoIdentidade = meta.story({
  args: { request, reload: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", {
        name: "Identidade ou representação conferida",
      }),
    ).toBeRequired();
    await expect(
      canvas.queryByRole("button", { name: "Preparar exportação" }),
    ).toBeNull();
  },
});
export const IdentidadeVerificada = meta.story({
  args: { request: { ...request, status: "verified" }, reload: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Preparar exportação" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Baixar exportação" }),
    ).toBeNull();
  },
});

export const PrepararEBaixar = meta.story({
  args: { request: { ...request, status: "verified" }, reload: fn() },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Preparar exportação" }),
    );
    const download = await canvas.findByRole("button", {
      name: "Baixar exportação",
    });
    await userEvent.click(download);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(
      canvas.queryByRole("button", { name: "Baixar exportação" }),
    ).toBeNull();
  },
});

export const Encerrado = meta.story({
  args: {
    request: {
      ...request,
      status: "resolved",
      resolution: "Pedido concluído.",
    },
    reload: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Pedido concluído.")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
});

export const ExportacaoExpiradaSimulada = meta.story({
  args: { request: { ...request, status: "verified" }, reload: fn() },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post(`${base}/download`, () =>
        HttpResponse.json(
          { title: "Exportação indisponível ou expirada." },
          { status: 404 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    const prepare = canvas.getByRole("button", { name: "Preparar exportação" });
    await userEvent.click(prepare);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Baixar exportação" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Exportação indisponível ou expirada.",
    );
    await expect(prepare).toBeEnabled();
  },
});

export const CorrecaoSemExportacao = meta.story({
  args: {
    request: { ...request, status: "verified", kind: "correction" },
    reload: fn(),
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: "Preparar exportação" }),
    ).toBeNull();
    await userEvent.type(
      canvas.getByLabelText("Desfecho"),
      "Cadastro corrigido.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Encerrar protocolo" }),
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(args.reload).toHaveBeenCalledOnce();
  },
});
