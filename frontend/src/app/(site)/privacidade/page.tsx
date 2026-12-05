import { PublicShell } from "@/design-system";
import { publicMetadata } from "../../site-metadata";

export function generateMetadata() {
  return publicMetadata(
    "/privacidade",
    "Privacidade no piloto",
    "Saiba quais dados o formulário de interesse do Modo Clínica coleta durante o piloto.",
  );
}

export default function Page() {
  return (
    <PublicShell>
      <h1>Privacidade no piloto local</h1>
      <p>
        Esta instalação usa dados sintéticos. O formulário de interesse registra
        o nome, a clínica e o e-mail informados para a operação da plataforma.
      </p>
      <p>
        A clínica pode registrar pedidos de titular e conferir o histórico de
        tratamento pelo painel administrativo. A política e os contatos de
        privacidade de produção serão publicados antes do atendimento real.
      </p>
    </PublicShell>
  );
}
