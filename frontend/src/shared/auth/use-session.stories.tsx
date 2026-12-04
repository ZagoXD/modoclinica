import { http, HttpResponse } from "msw";
import { expect, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { useSession } from "./use-session";

function SessionState() {
  const session = useSession();
  return (
    <p role="status">
      {session.unauthorized
        ? "Sessão encerrada"
        : (session.data?.role ?? session.error?.message)}
    </p>
  );
}

const meta = preview.meta({
  title: "Autenticação/Sessão",
  component: SessionState,
});

export const SessaoAtiva = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/auth/me", () =>
        HttpResponse.json({
          id: "recepcao-qa",
          role: "reception",
          clinicId: "clinica-qa",
          dentistId: null,
          notesAccess: false,
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("status")).toHaveTextContent("reception"),
    );
  },
});

export const SessaoEncerrada = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/auth/me", () =>
        HttpResponse.json({ title: "Sessão expirada" }, { status: 401 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("status")).toHaveTextContent("Sessão encerrada"),
    );
  },
});

export const FalhaTemporaria = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/auth/me", () =>
        HttpResponse.json({ title: "Serviço indisponível" }, { status: 503 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("status")).toHaveTextContent(
        "Serviço indisponível",
      ),
    );
  },
});
