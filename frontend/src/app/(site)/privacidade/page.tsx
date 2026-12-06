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
        O Modo Clínica é operado por 64.406.839 GUSTAVO LUIZ CONCEICAO ZAGO
        (Gustavo Dev), CNPJ 64.406.839/0001-07.
      </p>
      <p>
        Esta instalação usa dados sintéticos. Quando está habilitado para
        testes, o formulário de interesse registra o nome, a clínica e o e-mail
        informados para a operação da plataforma.
      </p>
      <p>
        Para pedidos sobre privacidade no Modo Clínica, escreva para{" "}
        <a href="mailto:skyziinxd@gmail.com">skyziinxd@gmail.com</a>. Informe
        como podemos ajudar e aguarde orientações antes de enviar documentos ou
        informações de saúde.
      </p>
      <p>
        A clínica pode registrar pedidos de titular e conferir o histórico de
        tratamento pelo painel administrativo. O aviso será atualizado antes do
        atendimento com dados reais.
      </p>
    </PublicShell>
  );
}
