# Validação inicial e configuração dos fornecedores

## AWS

Em 6 de dezembro de 2026, as instâncias `modoclinica-dev` e `modoclinica-prod` foram religadas em Ohio, na conta Touch Grass Later. As duas chegaram a `running` com verificações de instância e sistema `ok`. As APIs de [dev](https://dev.modoclinica.com/api/v1/version) e [produção](https://modoclinica.com/api/v1/version) responderam 200 por HTTPS. A conta estava no plano Free ativo com créditos disponíveis. Manter as instâncias ligadas consome esse saldo. O deploy existente promove a `main` automaticamente para dev e tem acionamento manual para produção. [Infraestrutura AWS](../../infra/aws/README.md) · [Planos AWS](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)

## Cloudflare e domínios

O piloto usa as zonas `modoclinica.com` e `pokenathso.com.br`, ambas no Free. Após a habilitação de Custom Hostnames em `modoclinica.com`, a origem de fallback `sites-dev.modoclinica.com` foi configurada e ficou ativa. Os túneis do Modo Clínica encaminham somente hosts configurados e rejeitam os demais. O único Custom Hostname do piloto é `clinica.pokenathso.com.br`. [Configuração do Cloudflare for SaaS](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/getting-started/)

Foi acrescentado um CNAME proxied `clinica-piloto.modoclinica.com` para o túnel de dev, com regra exata `^/api/v1/version$`. A regra preserva o TLS de origem `https://frontend:3443`, a CA e a validação do nome. O [endpoint de versão](https://clinica-piloto.modoclinica.com/api/v1/version) respondeu 200 com verificação TLS bem-sucedida. A home, `/login` e `/api/v1/clinic/subscription` responderam 404. A prova cobre DNS, certificado público e encaminhamento ao mesmo deploy. DOM-01 a DOM-03 implementam e homologam o site da clínica nesse host. Após o deploy `52dbff0`, a configuração do túnel de dev passou da versão 5 para a 6. O host do piloto aceita a home, `robots.txt`, `sitemap.xml`, ícone, recursos estáticos e a rota de versão. A home respondeu 200 para a clínica fictícia, com bloqueio de indexação. Login, API privada e URL interna da publicação continuaram indisponíveis.

Para remover o alias inicial, excluir o CNAME `clinica-piloto.modoclinica.com` em **DNS → Records** e a regra de mesmo nome no túnel de dev.

Em DOM-04, a zona `pokenathso.com.br` tem um CNAME com proxy ativo de `clinica.pokenathso.com.br` para `sites-dev.modoclinica.com`. Nenhuma alteração foi feita no apex ou no `www` do PokéNathso. O túnel encaminha a mesma rota pública exata de versão para os dois novos nomes em dev, preservando a validação TLS na origem. O túnel passou à versão 7 após o domínio externo publicar o site da segunda clínica fictícia em dev. As rotas públicas restritas, TLS e isolamento foram confirmados. O ciclo de renovação continua a ser observado na operação.

O hostname e seu certificado estão ativos na Cloudflare. O [endpoint no domínio externo](https://clinica.pokenathso.com.br/api/v1/version) respondeu 200 por HTTPS e apresentou um certificado válido emitido para `clinica.pokenathso.com.br`. A home, o login e a leitura de assinatura da clínica responderam 404. Dev e produção continuam respondendo na rota de versão.

O fallback atual atende apenas ao piloto em dev. Antes de cadastrar domínios de clientes para produção, definir o roteamento de produção e testar o isolamento entre ambientes. Para desfazer a prova, remover o CNAME do piloto na zona do PokéNathso, excluir seu Custom Hostname e retirar as duas regras novas de ingress no túnel de dev. Remover o fallback e seu CNAME somente se nenhum outro hostname os estiver usando.

As configurações da implementação são opcionais no SecureString `/modoclinica/<ambiente>/config/release-2-0`. O JSON separa as seções `api` e `frontend`. Dev aceita as chaves da integração de teste do Mercado Pago. Prod aceita o ID da clínica sintética, flags, parâmetros e templates Twilio do ensaio. A lista de hostnames públicos é definida por ambiente. Sem o parâmetro, o deploy mantém os efeitos externos da 2.0 desligados. Os valores ficam no parâmetro, fora do repositório e dos logs.

Para liberar um domínio, a operação confere a titularidade e registra evidência de DNS, certificado de borda ativo e origem TLS validada no ambiente correspondente. Em `api.App__VerifiedSiteHosts`, registrar uma única entrada `hostname-canônico=UUID-da-clínica` por domínio, separada por vírgula. Em `frontend.MODO_PUBLIC_CLINIC_HOSTS`, registrar o mesmo hostname sem o UUID. Entradas duplicadas, atribuição a outra clínica e prova vencida impedem verificação e publicação. Nomes simples são aceitos somente em desenvolvimento local no domínio sintético `example.test`. Nos ambientes AWS, páginas e API só encaminham o hostname SaaS do próprio ambiente ou os domínios públicos configurados. Um host de clínica nunca encaminha sessão ou painel.

Depois da atestação, o operador vincula o hostname com `verified=true`. A prova registrada vale por 30 dias e bloqueia tanto o acesso público quanto nova publicação ao vencer ou ao retirar a autorização da configuração. Para renovar, refazer a conferência e registrar novamente a verificação. Uma troca preserva o endereço publicado durante a checagem do substituto. A vinculação já verificada muda o domínio em uma transação, mantém o rascunho e requer nova publicação. A pausa desabilita o acesso imediatamente, preserva a reserva do nome e registra uma única transição na auditoria.

Quando a clínica solicita transferência ou encerramento, a API revoga a publicação imediatamente e mantém o vínculo reservado enquanto a operação tramita. O operador conclui após verificar o resultado com o registrador e guardar uma referência interna, liberando o hostname. As revisões antes públicas ficam no histórico e o rascunho segue disponível para a clínica editar. A API deixa a interação com o registrador e os ajustes de MX e pagamento a cargo da operação.

Para religar um hostname liberado, confira novamente a titularidade, DNS e TLS e registre `hostname-canônico=UUID-da-clínica@epoch-ms` em `App__VerifiedSiteHosts`, usando a data UTC da nova conferência em milissegundos desde 1970. A evidência precisa ser posterior à última liberação e estar datada até o momento do vínculo. Um hostname liberado exige essa prova nova mesmo que retorne à mesma clínica.

Os sites publicados usam `noindex` por padrão. Para autorizar indexação de um domínio comercial em produção, adicionar `hostname-canônico=UUID-da-clínica` em `App__IndexableSiteHosts` após o aceite da clínica. Um hostname já liberado também precisa de `@epoch-ms` posterior à liberação nessa autorização. A página tem endereço canônico e metadados próprios. O sitemap, quando habilitado, contém apenas a página daquele host. Sites de demonstração, domínios sintéticos e subdomínios de `modoclinica.com` seguem com `noindex`. O arquivo de regras para robôs permite a leitura da home para que os buscadores recebam o `noindex`. [Google Search Central](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

## Twilio

O piloto usa **My first Twilio account**. O console mostrou um número ativo da Luma, o remetente de produção **Luma WA** online e o WhatsApp Sandbox disponível para o celular de dev. O remetente não está associado a um Messaging Service. Inbound e fallback têm URLs POST configuradas e o callback de status está vazio. O inventário tem templates da Luma e exemplos genéricos. Para a agenda, criar templates utilitários em pt-BR para confirmação, comprovante e lembrete e verificar a aprovação necessária antes do envio. A troca dos webhooks da Luma fica em WA-04, depois de WA-03 publicar endpoints, verificar assinatura e testar rollback.

### Conferir o número da Luma

1. Abrir [Twilio Console](https://console.twilio.com/) e selecionar a conta ou subconta da Luma.
2. Entrar em **Communications → Numbers & senders → Overview → WhatsApp → menu do remetente → View details → Configuration details → Messaging configuration**. Confirmar se o número está registrado e online para WhatsApp. Anotar a subconta, o remetente e se há um Messaging Service associado. Se houver serviço, conferir as configurações de inbound do serviço antes de alterar o remetente. Número ativo em telefonia/SMS por si só não confirma WhatsApp. [Configuração do remetente](https://help.twilio.com/articles/55716185417627)
3. Registrar as URLs vigentes de inbound, fallback e status em local operacional privado. Quando WA-04 estiver pronto, usar **Edit Details** para trocar os callbacks de WhatsApp para HTTPS com POST. Testar o fluxo e restaurar as URLs anteriores se a entrega ou o inbound falharem. O cadastro do número também tem webhooks de voz e SMS e eles ficam fora da troca de WhatsApp.
4. Para envio, em **Account → API keys & tokens**, criar uma chave dedicada no ambiente e na conta/subconta corretos, com o menor acesso disponível. A integração usa Account SID, API Key SID, API Key Secret, remetente `whatsapp:+...` ou Messaging Service SID e os SIDs dos templates aprovados. O Auth Token da conta/subconta correta é separado e valida assinaturas dos callbacks. Account SID, tipo de remetente e existência de Messaging Service podem ser confirmados antes. Inserir segredos em parâmetros **SecureString** do ambiente quando a aplicação estiver pronta para consumi-los. [Chaves Twilio](https://www.twilio.com/docs/iam/api-keys) · [Validação de webhooks](https://www.twilio.com/docs/usage/webhooks/webhooks-security)

### Celular de dev

Em **My first Twilio account → Messaging → Try it out → Send a WhatsApp message**, o console apresenta **Connect to WhatsApp Sandbox**. Para vincular o celular de dev, escanear o QR pelo aparelho ou enviar `join <código mostrado no console>` ao número exibido. Em **Sandbox settings**, configurar as URLs de inbound e status de dev quando os endpoints existirem. O sandbox usa um número compartilhado e tem callbacks separados do remetente da Luma. A adesão expira e pode precisar ser repetida. [Sandbox WhatsApp](https://www.twilio.com/docs/whatsapp/sandbox)

A conta paga não tem a franquia limitada do trial. A Twilio aplica a tarifa padrão às mensagens do sandbox nessa conta, inclusive em dev. Usar o simulador de WA-01 a WA-03 na regressão de agenda, fila e webhooks e limitar o ensaio com entrega real ao celular autorizado. Test Credentials simulam operações compatíveis de SMS sem entrega ao aparelho. [Preço WhatsApp](https://www.twilio.com/en-us/whatsapp/pricing) · [Test Credentials](https://www.twilio.com/docs/iam/test-credentials)

Antes de configurar o Modo Clínica, substituir o Auth Token compartilhado. No console, abrir **Account → API keys & tokens → Auth Tokens → Request a secondary token**. Atualizar os serviços que ainda usam o token da conta e então escolher **Promote to Primary**. A promoção revoga o token anterior. Usar chave dedicada para chamadas de API e manter o token usado para validar os callbacks em armazenamento seguro. [Rotação de Auth Token](https://help.twilio.com/articles/223136027-How-to-Find-Your-Auth-Token-and-How-to-Change-It)

Foram criados e submetidos à aprovação como utilidade em pt-BR os templates `modoclinica_agenda_comprovante_v1`, `modoclinica_agenda_lembrete_v1` (com botão de confirmação), `modoclinica_agenda_alteracao_v1` e `modoclinica_agenda_cancelamento_v1`. Os SIDs ficam na configuração privada. A aprovação ainda estava pendente na última consulta. O ensaio de produção foi autorizado para um único celular, com máximo de três mensagens no total. Nenhuma mensagem foi disparada nesta etapa.

## Mercado Pago

O produto atualmente tem planos e regras de carência locais, eventos simulados e restrição de operação após suspensão. O checkout, a integração recorrente e seus webhooks entram em MP-01 a MP-03.

1. Abrir [Mercado Pago Developers — Suas integrações](https://www.mercadopago.com.br/developers/panel/app) e fazer login com a conta de vendedor do Modo Clínica no Brasil. Caso ainda não tenha conta de vendedor, iniciar o cadastro no Mercado Pago e concluir a verificação solicitada. A aplicação de teste é criada dentro dessa conta.
2. Clicar em **+ Criar aplicação → Criar manualmente**. Usar o nome **Modo Clínica**, indicar **desenvolvimento próprio** e selecionar **Assinaturas** (cobrança recorrente), conforme o seletor exibido. Concluir a criação e confirmar o nome da aplicação. [Painel do desenvolvedor](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/dashboard) · [API de Assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview)
3. No painel da aplicação, escolher **Teste → Credenciais** e guardar o **Access Token de teste** no SecureString de dev quando MP-01 definir o parâmetro. A Public Key é necessária somente se a implementação usar SDK de frontend, dispensável no checkout hospedado planejado. Em **Teste → Contas de teste**, criar um **comprador Brasil** se necessário para a jornada. Usar cartão de teste do próprio painel. [Credenciais](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/credentials) · [Contas de teste](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/test/accounts) · [Compra de teste](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-test/payment-approval)
4. Depois de MP-02, abrir **Webhooks → Configurar notificações → URL modo teste**. Inserir o endpoint HTTPS de dev e habilitar os eventos de assinatura e pagamento recorrente aplicáveis, incluindo `subscription_preapproval` e `subscription_authorized_payment`. Proteger a assinatura secreta no ambiente de dev e testar pelo simulador de notificações. A produção usará URL e credenciais próprias na promoção. [Notificações de assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/introduction)

A aplicação de Assinaturas e a conta compradora de teste no Brasil foram informadas pelo responsável. A autenticação e a compra via checkout ainda serão verificadas em MP-01. Renovar o Access Token compartilhado antes de configurar dev e conferir o seletor **Teste** no painel para confirmar o ambiente. Usar os novos segredos diretamente em armazenamento seguro.

A matriz de homologação cobre aprovação, pendência, recusa genérica, autorização adicional, saldo insuficiente, código de segurança incorreto, vencimento incorreto e erro de formulário. Exercitar no checkout hospedado os cenários oferecidos pela API de Assinaturas e simular no contrato local as demais respostas do provedor. Variar as bandeiras disponíveis e verificar o efeito na assinatura e nos direitos de acesso. Os dados de cartão de teste são consultados no painel no momento do ensaio.

A API autenticou o vendedor brasileiro de teste e criou um checkout pendente com `test_payer@testuser.com`. O retorno trouxe URL hospedada e a tentativa foi cancelada sem pagamento. E-mails comuns não servem para esta prova com vendedor de teste. A aprovação pelo checkout publicado em dev e a entrega do e-mail fiscal nesse ambiente ainda requerem a release e a configuração do webhook de teste. O aceite local exercitou a aprovação e o e-mail em Mailpit com o simulador.

## Configuração de domínios pelo painel

Em **Configurações → Gerenciar site da clínica → Configurar domínio**, o administrador escolhe conexão, migração ou solicitação de registro. O pedido dura sete dias e pertence à clínica. Retirar o pedido preserva o site ativo e o rascunho.

### Domínio registrado com DNS externo

1. A clínica informa o hostname que quer publicar, como `www.exemplo.com.br`.
2. A clínica publica no DNS atual o TXT apresentado pelo painel e seleciona **Verificar DNS**. O valor é exclusivo do pedido. Domínio registrado e acesso à conta do SaaS, por si só, não comprovam controle do DNS.
3. Após confirmar a posse, a operação cria o Custom Hostname na zona `modoclinica.com`, seleciona o ambiente correto como origem e prepara a validação de propriedade e do certificado da Cloudflare.
4. Após a preparação, a clínica aponta o CNAME do hostname para o alvo do ambiente mostrado no painel. Um subdomínio permite manter os nameservers, o site principal e o e-mail com o provedor atual. Para o domínio raiz, confira se o provedor suporta flattening ou ALIAS compatível. Caso contrário, use `www` com redirecionamento no provedor ou migre o DNS. O proxy de apex com IP da Cloudflare exige modalidade adicional. [Custom Hostnames](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/getting-started/) · [Apex proxying](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/apex-proxying/)
5. Depois de validar DNS, status do hostname, status do certificado e TLS de origem, a operação conclui o vínculo pelo procedimento de atestação acima. O TXT do Modo Clínica, sozinho, não libera publicação.

### Migração opcional de DNS

1. A clínica informa o hostname e o domínio da zona. A prova TXT deve ser publicada na zona atual e confirmada antes do provisionamento.
2. A operação adiciona a zona correta à Cloudflare e importa e revisa os registros com a clínica. Conferir A, AAAA, CNAME, MX, SPF, DKIM, DMARC, CAA e DNSSEC antes da troca.
3. A operação registra os nameservers retornados para aquela zona no endpoint V2-62. Cada zona usa os valores efetivamente atribuídos. A clínica visualiza os servidores no painel e os configura no registrador original.
4. **Verificar DNS** volta a conferir o TXT e a delegação. Com ambos válidos, seguir os passos de Custom Hostname e TLS. A migração muda o serviço DNS. A transferência do registro do domínio é um processo separado.

### Novo domínio

A administração da clínica pode consultar o nome desejado em **Configurar domínio**. O painel mostra disponibilidade, alternativas e os preços do primeiro ano e da renovação. Para extensões sem suporte, a clínica pode registrar no fornecedor e voltar ao fluxo de domínio existente. Na conta do Modo Clínica, a consulta de `.com.br` retornou `extension_not_supported`, com encaminhamento ao Registro.br.

A cotação é uma consulta. A confirmação valida a assinatura, o adicional Site, a disponibilidade e os valores atuais. A compra integrada registra o domínio por um ano na Cloudflare, com renovação automática desativada, e acompanha o vínculo por DNS e HTTPS. A operação habilita o token do Registrar, o limite de compra e a cobrança do provedor conforme o [fluxo comercial](fluxos-comerciais.md#compra-pelo-administrador). [Cloudflare Registrar API](https://developers.cloudflare.com/registrar/registrar-api/) · [Consulta de disponibilidade](https://developers.cloudflare.com/api/resources/registrar/methods/check/)

### Conexão com uma autorização

O fluxo semelhante ao Resend pode usar Domain Connect para aplicar registros com autorização do dono do domínio. A Cloudflare exige aprovação do template do serviço e assinatura dos pedidos. O retorno do provedor deve ser seguido de conferência do TXT no DNS. Mantenha a configuração manual para registradores e provedores DNS sem template compatível. [Requisitos de Domain Connect na Cloudflare](https://developers.cloudflare.com/dns/reference/domain-connect/)

### Ativação automática para hostnames comprovados

O piloto usa o parâmetro seguro `/modoclinica/prod/config/cloudflare-domains` para a credencial de serviço, a conta, a zona do produto, o alvo CNAME e, quando necessário, um hostname piloto já preparado. O parâmetro é separado da configuração 2.0 para permitir rollback da aplicação. A autorização da credencial separa a edição de DNS das permissões de certificados restritas à zona do Modo Clínica. A AWS não precisa de nova instância.

A clínica interna com cupom pode usar hostnames livres de zonas ativas na conta Cloudflare do Modo Clínica. Para domínios externos, a aplicação exige o TXT da clínica. Na migração, cria ou lê a zona e mostra os nameservers atribuídos. A finalização exige que o DNS público corresponda à delegação e que a Cloudflare marque a zona como ativa. Para manter o DNS externo, a clínica adiciona o CNAME indicado no provedor, em modo DNS quando o provedor oferece proxy para esse registro.

O sistema reserva cada hostname para uma clínica, confere o teto gratuito antes de provisionar e preserva apontamentos existentes. A confirmação do Custom Hostname e do certificado precisa estar ativa na API da Cloudflare. A API confirma o apontamento antes de vincular. O túnel aceita os caminhos públicos de site e a aplicação consulta a publicação vinculada ao hostname. As rotas privadas continuam na origem SaaS. A revisão do site permanece a cargo da clínica antes de publicar.
