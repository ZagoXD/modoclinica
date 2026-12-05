import { PublicShell } from "@/design-system";
import { publicMetadata } from "../../site-metadata";

export function generateMetadata() {
  return publicMetadata(
    "/privacidade",
    "Privacidade no piloto",
    "Saiba como o Modo Clínica trata informações durante a homologação.",
  );
}

export default function Page() {
  return (
    <PublicShell>
      <h1>Privacidade no piloto</h1>
      <p>
        Esta instalação usa dados sintéticos. Quando está habilitado para
        testes, o formulário de interesse registra o nome, a clínica e o e-mail
        informados para a operação da plataforma.
      </p>
      <p>
        A clínica pode registrar pedidos de titular e conferir o histórico de
        tratamento pelo painel administrativo. A política e os contatos de
        privacidade de produção serão publicados antes do atendimento real.
      </p>
    </PublicShell>
  );
}
