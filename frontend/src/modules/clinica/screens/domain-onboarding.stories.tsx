import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DomainOnboarding } from "./domain-onboarding";

const meta = preview.meta({
  title: "Módulos/Configurar domínio",
  component: DomainOnboarding,
  args: { onLinked: fn() },
});
const path = "/api/v1/clinic/site/domain-request";
const domain = {
  hostname: "www.clinica.example.test",
  mode: "connect",
  zone: null,
  state: "awaiting_txt",
  txtName: "_modoclinica.www.clinica.example.test",
  txtValue: "modo-clinica-prova-qa",
  cnameTarget: "sites-prod.modoclinica.com",
  nameservers: [],
  expiresAt: "2027-01-01T15:00:00Z",
};

export const CupomPermitePrepararDominio = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(path, () =>
        HttpResponse.json({ ...domain, state: "upgrade_required" }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/A preparação do domínio foi concluída/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Ver planos e assinatura" }),
    ).toHaveAttribute("href", "/painel#assinatura");
  },
});

export const DNSExistenteComFalhaERecuperacao = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let staged: typeof domain | undefined;
    let fail = true;
    msw.use(
      http.get(path, () =>
        staged
          ? HttpResponse.json(staged)
          : new HttpResponse(null, { status: 204 }),
      ),
      http.put(path, async ({ request }) => {
        await expect(await request.json()).toEqual({
          mode: "connect",
          hostname: domain.hostname,
          zone: null,
        });
        staged = domain;
        return HttpResponse.json(staged);
      }),
      http.post(path + "/verify", () => {
        if (fail) {
          fail = false;
          return HttpResponse.json(
            { title: "Consulta DNS indisponível." },
            { status: 503 },
          );
        }
        staged = { ...domain, state: "awaiting_edge" };
        return HttpResponse.json(staged);
      }),
      http.delete(path, () => {
        staged = undefined;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Endereço do site" }),
      domain.hostname,
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Gerar instruções" }),
    );
    await expect(await canvas.findByText(domain.txtValue)).toBeVisible();
    await expect(canvas.getByText(domain.cnameTarget)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Verificar DNS" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Consulta DNS indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Verificar DNS" }),
    );
    await expect(
      await canvas.findByText(/Aguardando a validação do endereço e do HTTPS/),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirar solicitação" }),
    );
    await expect(
      await canvas.findByRole("form", { name: "Nova solicitação de domínio" }),
    ).toBeVisible();
  },
});

export const MigracaoAguardaNameservers = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    const request = {
      ...domain,
      mode: "migrate",
      zone: "clinica.example.test",
      state: "awaiting_nameservers",
      txtName: "_modoclinica.clinica.example.test",
      nameservers: ["primeiro.ns.cloudflare.com", "segundo.ns.cloudflare.com"],
    };
    let staged = false;
    msw.use(
      http.get(path, () =>
        staged
          ? HttpResponse.json(request)
          : new HttpResponse(null, { status: 204 }),
      ),
      http.put(path, async ({ request: sent }) => {
        await expect(await sent.json()).toEqual({
          mode: "migrate",
          hostname: request.hostname,
          zone: request.zone,
        });
        staged = true;
        return HttpResponse.json(request);
      }),
      http.post(path + "/verify", () => HttpResponse.json(request)),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.selectOptions(
      await canvas.findByRole("combobox"),
      "migrate",
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Endereço do site" }),
      domain.hostname,
    );
    await userEvent.type(
      canvas.getByRole("textbox", {
        name: "Domínio que contém os registros DNS",
      }),
      "clinica.example.test",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Gerar instruções" }),
    );
    await expect(
      await canvas.findByText("primeiro.ns.cloudflare.com"),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Verificar DNS" }),
    );
    await waitFor(() =>
      expect(
        canvas.getByText(/Aguardando a troca dos nameservers/),
      ).toBeVisible(),
    );
  },
});

export const RegistroComEncaminhamento = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let requested = "";
    msw.use(
      http.get(
        "/api/v1/clinic/site/registrar/order",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.get("/api/v1/clinic/site/registrar/quote", () =>
        HttpResponse.json([]),
      ),
      http.get(path, () =>
        requested
          ? HttpResponse.json({
              ...domain,
              hostname: requested,
              mode: "register",
              state: "awaiting_quote",
              txtName: null,
              txtValue: null,
            })
          : new HttpResponse(null, { status: 204 }),
      ),
      http.put(path, async ({ request }) => {
        const body = (await request.json()) as { hostname: string };
        requested = body.hostname;
        return HttpResponse.json({
          ...domain,
          hostname: requested,
          mode: "register",
          state: "awaiting_quote",
        });
      }),
      http.delete(path, () => {
        requested = "";
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    for (const [hostname, registrar] of [
      ["clinica.example.com.br", "Consultar no Registro.br"],
      ["clinica.example.com", "Consultar e registrar na Cloudflare"],
    ]) {
      await userEvent.selectOptions(
        await canvas.findByRole("combobox"),
        "register",
      );
      await userEvent.type(
        canvas.getByRole("textbox", { name: "Domínio desejado" }),
        hostname,
      );
      await userEvent.click(
        canvas.getByRole("button", { name: "Solicitar cotação" }),
      );
      await expect(
        await canvas.findByRole("link", { name: registrar }),
      ).toBeVisible();
      await expect(
        canvas.queryByRole("button", { name: "Verificar DNS" }),
      ).toBeNull();
      await userEvent.click(
        canvas.getByRole("button", { name: "Retirar solicitação" }),
      );
    }
  },
});

export const RetomaRegistroEAtualizaEditor = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    const registrar = "/api/v1/clinic/site/registrar";
    let linked = false;
    msw.use(
      http.get(path, () =>
        HttpResponse.json({
          ...domain,
          mode: "register",
          state: linked ? "linked" : "expired",
          txtName: null,
          txtValue: null,
        }),
      ),
      http.get(registrar + "/order", () =>
        HttpResponse.json({
          hostname: domain.hostname,
          registrationUsd: 10,
          renewalUsd: 12,
          state: linked ? "linked" : "registered",
        }),
      ),
      http.post(registrar + "/order/refresh", () => {
        linked = true;
        return HttpResponse.json({
          hostname: domain.hostname,
          registrationUsd: 10,
          renewalUsd: 12,
          state: "linked",
        });
      }),
    );
  },
  play: async ({ canvas, args }) => {
    await expect(
      await canvas.findByText(/Aguardando DNS e HTTPS/),
    ).toBeVisible();
    await expect(
      await canvas.findByText(
        /Domínio verificado e vinculado/,
        {},
        { timeout: 3000 },
      ),
    ).toBeVisible();
    await expect(args.onLinked).toHaveBeenCalledOnce();
  },
});

export const RecuperaConsultaComSolicitacaoExpirada = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let fail = true;
    msw.use(
      http.get(path, () => {
        if (fail) {
          fail = false;
          return HttpResponse.json(
            { title: "Solicitação indisponível." },
            { status: 503 },
          );
        }
        return HttpResponse.json({ ...domain, state: "expired" });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Solicitação indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar solicitação" }),
    );
    await expect(
      await canvas.findByText(/A solicitação expirou/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("form", { name: "Nova solicitação de domínio" }),
    ).toBeVisible();
    await expect(canvas.queryByText(domain.txtValue)).toBeNull();
  },
});

export const VinculadoEmLeitura = meta.story({
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(path, () => HttpResponse.json({ ...domain, state: "linked" })),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Domínio verificado e vinculado/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Verificar DNS" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Retirar solicitação" }),
    ).toBeNull();
    await expect(canvas.queryByText(domain.txtValue)).toBeNull();
  },
});

export const AtivacaoAutomatica = meta.story({
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let staged: undefined | (typeof domain & { automatic: boolean });
    let checks = 0;
    const original = window.setTimeout;
    window.setTimeout = ((
      handler: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) =>
      original(
        handler,
        delay === 8000 ? 100 : delay,
        ...args,
      )) as typeof window.setTimeout;
    msw.use(
      http.get(path, () =>
        staged
          ? HttpResponse.json(staged)
          : new HttpResponse(null, { status: 204 }),
      ),
      http.put(path, () => {
        staged = { ...domain, automatic: true };
        return HttpResponse.json(staged);
      }),
      http.post(path + "/verify", () => {
        checks += 1;
        if (checks === 2)
          return HttpResponse.json(
            { title: "Consulta indisponível." },
            { status: 503 },
          );
        staged = {
          ...domain,
          automatic: true,
          state: checks === 1 ? "awaiting_tls" : "linked",
        };
        return HttpResponse.json(staged);
      }),
    );
    return () => {
      window.setTimeout = original;
    };
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Endereço do site" }),
      domain.hostname,
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Gerar instruções" }),
    );
    await expect(
      await canvas.findByText(/Aguardando o apontamento DNS e o certificado/),
    ).toBeVisible();
    await expect(
      await canvas.findByText(/Domínio verificado e vinculado/),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});
