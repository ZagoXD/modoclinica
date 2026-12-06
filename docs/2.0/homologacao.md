# Homologação em dev e demonstração em produção

## Dev

- **Assinatura:** usar checkout Mercado Pago no modo Teste, com comprador e cartões do provedor. Demonstrar aprovação, recusa, timeout, renovação, carência e cancelamento pelo contrato e pelo simulador. Credenciais de teste ficam restritas a dev.
- **Nota fiscal:** após o evento de cobrança simulada aprovado ou outro gatilho fiscal de teste, enfileirar um único e-mail por fatura/competência com assunto **[SIMULAÇÃO] Nota fiscal de teste**. Incluir referência fictícia, competência, itens e valor em texto e marcar o corpo como **Sem valor fiscal**. Não gerar chave, XML, DANFSe ou transmissão a emissor. Usar Mailpit localmente. No dev implantado enviar somente para o destino de teste configurado, com destinatários autorizados e registros sem dados clínicos.
- **WhatsApp:** usar o número compartilhado do Sandbox em **My first Twilio account** e conectar o celular de dev com QR ou código de adesão. Ajustar inbound e callback de status do Sandbox para as rotas HTTPS de dev após WA-03. O sandbox já existe e não precisa contratar linha. Usar simulador em regressões e teste real pontual com lista de destinatários, quota e teto. O sandbox da conta paga pode gerar custo. [Sandbox da Twilio](https://www.twilio.com/docs/whatsapp/sandbox)

No teste de criação da assinatura, a API do Mercado Pago aceitou `test_payer@testuser.com` como `payer_email` com o vendedor de teste e devolveu o checkout hospedado em estado pendente. A tentativa foi cancelada sem pagamento. Esse resultado verifica a criação do link. A aprovação usando um cartão de teste e a entrega do e-mail fiscal ainda precisam ser verificadas no dev implantado.

Os contratos locais de fornecedor exercitam a API C# e o PostgreSQL com servidores HTTP descartáveis, sem credenciais externas. Use `python backend-dotnet/tests/run_stack.py provider -v` para checkout, recuperação da parcela e vigência. Use `python backend-dotnet/tests/run_stack.py whatsapp -v` para entrega, confirmação, opt-out, isolamento e limite de três mensagens. O CI agrega a cobertura dessas duas execuções à cobertura unitária e de contrato.

No dev implantado, configurar `Billing__SimulationRecipient=ok@lettermint.dev` no parâmetro privado da release. Esse destino produz entrega simulada na Lettermint e fica fora da franquia. Na homologação, conferir um pagamento aprovado, uma linha fiscal de teste, o processamento da fila e um evento de entrega do provedor. Associar a evidência à referência interna da tentativa, sem divulgar os segredos do webhook. [Destinos de teste da Lettermint](https://lettermint.co/docs/platform/emails/sending-test-emails)

## Clínica fictícia em produção

O operador provisiona uma clínica sintética, com contas nominativas, papéis normais de administrador/recepção/dentista e MFA aplicável. Uma **concessão temporária de demonstração** no backend libera apenas o plano e adicionais escolhidos para aquela clínica. É um direito de uso não comercial separado de assinatura e fatura. A UI mostra **Demonstração · acesso até [data] · sem cobrança**.

1. A operação identifica previamente a clínica como sintética. Serviço ou comando administrativo autenticado permite emitir concessão apenas para clínicas de demonstração em lista autorizada. Registrar clínica, ambiente, plano, recursos permitidos, prazo, finalidade, operador e motivo. O prazo padrão é 24 horas, revogável a qualquer momento. Renovação exige novo registro. Sem autosserviço ou concessão por parâmetros, cookie, cabeçalho ou papel do usuário.
2. O mesmo mecanismo de autorização de tenant e direitos de uso da assinatura paga considera a concessão para esse tenant. O aviso de demo não substitui as verificações no servidor. Usar relógio no backend, limite de uso e alertas de expiração. Uma concessão expirada ou revogada para de autorizar novas ações e envios, mesmo se um job foi enfileirado antes. A plataforma mantém trilha e procedimentos de encerramento de host, canal e conta.
3. A clínica de demonstração não cria checkout comercial, customer no gateway, débito, recorrência, receita nem emissão fiscal real. Aplicar bloqueio no serviço de criação e no worker/adapter, inclusive em tarefas agendadas e retentativas. O extrato operacional e a auditoria identificam essa origem. Clientes comerciais e tentativas normais continuam sujeitos a pagamento e elegibilidade fiscal. A plataforma não concede demo a tenant que já tenha assinatura real.
4. O site de produção da demo usa um hostname dedicado com noindex, conteúdo fictício e contato controlado. A hospedagem autoriza um único par de clínica e hostname, além de exigir a concessão vigente e a prova de DNS e TLS. A revogação ou expiração retira a página pública do ar. O hostname piloto atual da Cloudflare aponta para dev. O painel da demo exige login normal e não usa credenciais públicas ou compartilhadas.
5. O ensaio com o número de produção **Luma WA** é possível para a clínica fictícia depois de publicar WA-03. Validar/remover dependências atuais, salvar configuração anterior, habilitar destinatários de teste permitidos, templates pertinentes e um teto de custo. Trocar somente os callbacks de WhatsApp do remetente, evitando que mensagens legadas sejam atribuídas a um paciente fictício. Executar ensaio controlado, observar logs e desfazer o vínculo ao final ou diante de falhas. Nunca compartilhar o mesmo remetente ativo entre duas clínicas. Validação do Sandbox em dev e validação de Luma WA em produção usam roteamento explícito por ambiente.

O comprovante com o botão **Confirmar horário** usa `modoclinica_agenda_comprovante_v2`. O comprovante de texto v1 tem histórico próprio. No ensaio, escolher os SIDs aprovados junto com o remetente da Luma e conferir o vínculo da resposta à revisão atual da consulta. O teto na produção é de três tentativas de envio para o único número autorizado.

Para preparar acessos sintéticos em um ambiente ainda sem operações, gerar a fixture com `python infra/aws/prepare-demo.py prod <diretório-privado>` ou usar `dev` para credenciais distintas. O SQL contém apenas hashes e dados fictícios. O arquivo `access.json` contém senhas aleatórias e deve ficar no diretório privado escolhido. Aplicar o SQL somente após a promoção e a confirmação do banco de destino. Em produção o script aborta se já houver clínica ou conta cadastrada. Configurar `App__DemoClinicId` com o ID gerado, usar a conta temporária de operação para conceder a demo e desativá-la após a configuração. Cada perfil do painel usa as regras normais de login e MFA do ambiente.

## O que demonstrar

| Local | Prova |
| --- | --- |
| Produção, clínica sintética | Login e permissões, agenda, publicação do site de demonstração, confirmação e lembrete enviados pelo número de produção só para o celular autorizado, recebimento de resposta e expiração do acesso. |
| Dev | Jornada completa de assinatura com checkout Mercado Pago Teste e e-mail fiscal simulado. Validar falhas e conciliação, sem processar dinheiro. Para uma apresentação que precise mostrar os dois blocos, abrir dev para checkout e nota simulada e voltar a produção para os fluxos operacionais. |
| Produção, piloto pago posterior | Primeiro pagamento real e NFS-e real somente após aceite da [issue fiscal](https://github.com/ZagoXD/modoclinica/issues/166) e demais verificações comerciais e de privacidade aplicáveis. |

Testar concessão cruzada, tentativa por admin da clínica de criar a própria concessão, troca indevida de tenant, expiração com jobs em fila, revogação concorrente, destinatário não permitido, destino de dev em callback de produção, isolamento de métricas e zero chamadas aos adapters comerciais/fiscais na demo. Registrar duração, operador, confirmação de nenhum evento fiscal ou pagamento e, se houver WhatsApp real, Message SIDs e custos sem dados pessoais nas evidências públicas.

## Evidências de 6 de dezembro de 2026

| Ambiente | Verificação | Resultado |
| --- | --- | --- |
| CI | [PR #167](https://github.com/ZagoXD/modoclinica/pull/167) e [PR #168](https://github.com/ZagoXD/modoclinica/pull/168) | Merges com todos os checks obrigatórios aprovados. [Cobertura final do PR #168](https://github.com/ZagoXD/modoclinica/actions/runs/47664844747) em 4.922/4.937 linhas (99,7%) e 2.345/2.374 ramificações (98,8%). |
| Dev | [Deploy e revalidação da configuração](https://github.com/ZagoXD/modoclinica/actions/runs/47663992129) | Acesso autenticado dos três perfis. Dois sites HTTPS para clínicas fictícias distintas, isolamento, publicação, rollback e desativação demonstrados. |
| Dev | Checkout Mercado Pago Teste | A API publicada devolveu o checkout hospedado. A mesma operação devolveu o mesmo checkout. Um pagador fora do domínio de teste e um callback sem assinatura foram recusados. A confirmação por cartão de teste e o webhook assinado aguardam autenticação e configuração no painel do Mercado Pago. |
| Dev | Transporte Lettermint | O provedor aceitou com HTTP 202 uma mensagem fiscal simulada para o endereço de teste. O ensaio foi isolado da cobrança. Ainda falta o envio automático após pagamento aprovado e a confirmação de entrega pelo fluxo de checkout. |
| Produção | [Promoção da base `52dbff0`](https://github.com/ZagoXD/modoclinica/actions/runs/47664936672) | Clínica fictícia ativa, MFA exigido para administração, recepção e dentista. Operação concedeu acesso temporário. Uma conta administrativa descartável comprovou criação e cancelamento na agenda e foi desativada. A base registrou uma concessão ativa, zero tentativas de checkout, zero pagamentos, zero eventos de faturamento e zero jobs de WhatsApp. |
| Produção | Ensaio Luma WA | WhatsApp real desativado no parâmetro da release. Os templates de comprovante, lembrete, alteração e cancelamento estavam pendentes de análise da Meta. Nenhuma mensagem foi enviada. |

A conta AWS permaneceu no plano Free ativo. Os arquivos de acesso ficam fora do repositório. A demonstração usa o prazo padrão de 24 horas. A [issue #166](https://github.com/ZagoXD/modoclinica/issues/166) permanece aberta para emissão fiscal real.

## Release `444717f`

O [CI do PR #172](https://github.com/ZagoXD/modoclinica/actions/runs/47668997296) aprovou a versão final do código com 5.128/5.142 linhas (99,7%) e 2.501/2.526 ramificações (99,0%) na API. Passaram 377 testes xUnit, 670 contratos HTTP com PostgreSQL, 24 testes do Mercado Pago simulado, 9 testes do provedor WhatsApp simulado, 242 stories no catálogo e 27 casos Playwright.

- No [dev implantado](https://github.com/ZagoXD/modoclinica/actions/runs/47669698903), as duas publicações piloto permaneceram disponíveis após a migração. O checkout v1 manteve a referência e a URL. Uma segunda clínica fictícia iniciou checkout v2 com plano Clínica e Site. O Mercado Pago Teste confirmou R$ 198 de recorrência, dos quais R$ 49 do Site. O cancelamento pelo painel foi confirmado pelo worker, e o pedido repetido devolveu o mesmo resultado. Nenhum pagamento foi aprovado nesse ensaio.
- O WhatsApp simulado em dev validou vínculo, cotação, liberação, comprovante e franquia da agenda. O canal do ensaio foi desativado após a verificação. Nenhum SMS nem WhatsApp real saiu do dev.
- A [release em produção](https://github.com/ZagoXD/modoclinica/actions/runs/47670042809) publicou o [site da clínica fictícia](https://clinica-demo.modoclinica.com/). A página respondeu 200 por HTTPS com `noindex`. `robots.txt` bloqueou rastreamento. Login, sitemap e API privada no mesmo hostname devolveram 404. Também foram demonstradas retirada e republicação do site. As contas descartáveis de validação ficaram desativadas. O banco tinha uma concessão e uma publicação, sem checkout, pagamentos, eventos de cobrança ou jobs de WhatsApp.

## Ensaio externo de 6 de dezembro de 2026

- O simulador do Mercado Pago enviou o evento assinado de planos e assinaturas para dev e recebeu HTTP 204. A configuração está na aplicação da conta vendedora de teste.
- O checkout hospedado confirmou uma parcela fictícia de R$ 149. O ensaio usou o endereço exato do comprador de teste, o cartão fictício e a conta vendedora marcada pelo provedor como `test_user`. Com um endereço diferente, o checkout recusou a tentativa. A API de consulta retornou `approved` com `live_mode: true`; a conciliação exige a confirmação autenticada do vendedor de teste e compara o e-mail do comprador com o checkout quando recebe esse indicador. O gatilho e a deduplicação da nota simulada foram cobertos em contrato HTTP com PostgreSQL.
- A Twilio confirmou `delivered` para uma mensagem de homologação em texto livre do Luma WA ao destinatário autorizado. A mensagem de entrada abriu a janela de atendimento. Foi usada uma das três mensagens autorizadas. A entrega dos templates de agenda depende da aprovação da Meta.

- O [PR #175](https://github.com/ZagoXD/modoclinica/pull/175) preserva o instante da aprovação ao persistir em UTC. Após o [deploy de dev](https://github.com/ZagoXD/modoclinica/actions/runs/47675327472), a aplicação conciliou a parcela, registrou um pagamento de teste e enviou automaticamente a nota ao destino simulado do Lettermint, que retornou HTTP 202. O reprocessamento do evento manteve um único pagamento e a fila fiscal vazia.
- O portal do comprador exibiu a assinatura, a próxima parcela e a seleção de meio de pagamento. O provedor confirmou o cancelamento das duas assinaturas usadas no ensaio.
- O [CI final](https://github.com/ZagoXD/modoclinica/actions/runs/47674678680) registrou 5.136/5.150 linhas (99,7%) e 2.509/2.534 ramificações (99,0%) na API.

A emissão fiscal oficial segue na [issue #166](https://github.com/ZagoXD/modoclinica/issues/166).

### Checkout transparente com CardForm

- O candidato do [PR #177](https://github.com/ZagoXD/modoclinica/pull/177) foi publicado temporariamente em dev para homologação antes do merge. Em **Visão geral → Plano e assinatura simulada**, o navegador selecionou Clínica + Site, abriu a página do painel com os três campos sensíveis em iframes do Mercado Pago e enviou a assinatura com cartão e conta fictícios.
- O Mercado Pago confirmou a primeira parcela fictícia de R$ 198 e agendou a próxima para 6 de janeiro de 2027. O webhook implantado respondeu HTTP 204, a inbox registrou a conciliação e o histórico exibiu uma parcela por R$ 198 com R$ 49 de Site. O Lettermint respondeu HTTP 202 ao disparo automático da nota para seu endereço de simulação.
- A mesma assinatura apareceu no portal do comprador. O comprador fictício alterou o cartão principal e o provedor exibiu a confirmação. O cancelamento solicitado no painel foi confirmado pelo Mercado Pago após o ensaio.
- A Twilio ainda retornava `pending` para os quatro templates de agenda na revisão. Os sites piloto responderam via TLS 1.3. O certificado do domínio externo estava válido até 6 de março de 2027, e a renovação efetiva permanece para observação no ciclo real.
