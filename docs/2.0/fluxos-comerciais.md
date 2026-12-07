# Documentação, cortesia e assinatura no painel

A implementação e as evidências estão vinculadas à [issue #185](https://github.com/ZagoXD/modoclinica/issues/185).

## COM-02 · Validação do titular da linha

O administrador preenche os dados da clínica para um pedido de linha local brasileira. A API usa a regulamentação atual da Twilio do tipo business e limita os comprovantes aos tipos aceitos para a linha. A clínica informa os dados do titular, confirma o envio ao fornecedor e anexa os comprovantes apenas para aquele pedido. Dados de pacientes ficam fora da jornada.

Transmitir os arquivos à Twilio pelo endpoint oficial de upload, com limite de tamanho, validação de formato e nomes técnicos. O Modo Clínica guarda os identificadores do fornecedor, estado e trilha de auditoria por pedido. Usar o acesso Twilio atribuído à clínica. Em ambiente sintético, usar o provedor local. Configuração de produção desabilitada até homologar os requisitos de privacidade e as credenciais.

O pedido pode aguardar documentos, passar por avaliação, aguardar revisão, receber rejeição com orientação para reenvio ou ter a aprovação confirmada pela Twilio. Repetição, timeout e concorrência precisam de estado conciliável. Provisionamento depende de confirmação do bundle, aceite da cotação e autorização comercial. O envio de documentos por si só não compra uma linha.

Aceite · Envio válido, tipo e tamanho recusados, acesso cruzado recusado, provedor indisponível, entrega repetida, aprovação e rejeição, compra impedida antes da aprovação. Conferir o banco e os logs para confirmar a ausência de arquivos, nomes originais e dados cadastrais do titular.

## COM-03 · Limites da cortesia

A clínica com cupom consulta inventário, prepara o site, verifica posse do DNS e pede cotações. O painel apresenta as ofertas e mantém o formulário acessível. A API confere a assinatura na ação final, antes de vincular domínio ou WhatsApp, aceitar uma compra ou iniciar provisionamento. Em caso de bloqueio, a tela direciona a administração para Plano e assinatura. Remoção de um vínculo já existente continua acessível.

Aceite · Cotações disponíveis, cupom ativo, cupom vencido, compra ou vínculo sem efeitos no banco/provedor, fluxo de conta paga, desvinculação e permissões de administrador e operação.

## COM-04 · Contratação e upgrade pelo painel

O administrador vê plano, valor recorrente e adicionais, confirma a escolha junto do provedor e acompanha o resultado no painel. A conversão da cortesia mantém o acesso atual até confirmação efetiva do pagamento. Um upgrade de contrato existente altera o preço da assinatura atual ou agenda sua substituição sem duas cobranças concorrentes. A API confere o valor e a titularidade do contrato com o Mercado Pago, preserva dados e limites existentes e torna notificações e novas tentativas idempotentes.

Aceite · Alteração aprovada, recusa, oferta vencida, conta alheia, ambiente de cobrança indisponível, duplicidade, reconciliação e preservação do período já pago. Validar simulador e Mercado Pago em dev com dados sintéticos. Em produção, a ativação de cobranças exige credenciais live e política fiscal aprovada.

Referências · [Twilio Regulatory Compliance](https://www.twilio.com/docs/phone-numbers/regulatory/api) · [Upload de documentos](https://www.twilio.com/docs/phone-numbers/regulatory/api/supporting-documents) · [Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/subscription-management)

## Configuração de produção

O parâmetro seguro de cada ambiente `/modoclinica/<ambiente>/config/twilio-regulatory` recebe, por clínica, as chaves `TwilioRegulatory__Clinics__<uuid sem hífens>__AccountSid` e `TwilioRegulatory__Clinics__<uuid sem hífens>__AuthToken`. Use a conta designada para a clínica. O envio de documentos depende dessa configuração e da revisão de privacidade. Para autorizar o ato de compra, configurar separadamente `PurchasesEnabled` e `MaximumProviderMonthlyUsd` usando o mesmo prefixo. Um operador publica a cotação em BRL e confirma a compra após o aceite e a aprovação da Twilio. Se houver timeout, o pedido entra em conferência e a operação procura o número pelo identificador do pedido antes de qualquer nova tentativa.

No parâmetro `release-2-0` de produção, o Mercado Pago usa `Billing__CheckoutMode=live`, `Billing__LiveEnabled=true`, `Billing__LiveSellerId`, `Billing__LivePublicKey`, `Billing__LiveAccessToken` e `Billing__LiveWebhookSecret`. A ativação depende da conclusão fiscal na issue #166. O webhook confirma uma venda real pela assinatura da requisição, titularidade do vendedor, identificação da assinatura, moeda e valor esperado. As credenciais ficam no SecureString.

## Evidências do PR 186

- COM-02 enviou arquivos sintéticos para a fixture Twilio, verificou recusas e recuperação, confirmou aprovação e provisão simulada e conciliou o mesmo número sem repetir a compra. Uma consulta de leitura à Twilio confirmou para linha local brasileira os tipos `commercial_registrar_excerpt`, `utility_bill`, `tax_document`, `rental_receipt` e `title_deed`, além dos campos de razão social, CNPJ e endereço.
- COM-03 validou que a clínica com cupom pode preparar e consultar, e que a cotação mantém o estado após a recusa de aceite. O teste de integração conferiu a prova de domínio, o bloqueio de ativação do remetente e o efeito persistido por clínica.
- COM-04 confirmou a conversão só após aprovação, a alteração de preço no mesmo contrato e o histórico com valores anteriores preservados. O teste também verificou oferta antiga, conta diferente, repetição de pedido, valor em divergência e ciclo com pagamento já registrado.
- A API atingiu 99,6% de linhas e 98,5% de ramificações. Passaram 504 testes xUnit, 711 contratos HTTP, 33 contratos com a fixture de integrações e 12 contratos específicos de WhatsApp. A cobertura do frontend alterado foi 97,30% de linhas e 95,73% de ramificações. Passaram 289 stories no catálogo estático e 27 testes Playwright. [CI do PR 186](https://github.com/ZagoXD/modoclinica/actions/runs/47726338813)

A validação automatizada usou dados sintéticos. O envio de comprovantes reais ainda depende da habilitação regulatória e de privacidade de cada clínica. A cobrança real do Mercado Pago fica condicionada às credenciais e ao webhook de produção e à conclusão da issue fiscal. Nenhuma linha ou domínio foi comprado durante a homologação.

## Compra pelo administrador

Em **Configurações → Linha dedicada**, a cotação ao vivo grava o número, o preço em USD e a versão no pedido da clínica. Solicitações antigas em aberto passam a usar o mesmo pedido ao cotar novamente. Os documentos continuam segregados pelas credenciais designadas para a clínica. A confirmação consulta a aprovação e o preço atual, verifica a assinatura e registra a tentativa antes de chamar a Twilio. Um resultado incerto permite a consulta pelo número e pelo identificador do pedido, sem repetir a compra. O número contratado ainda passa pelo fluxo de integração do WhatsApp.

Em **Configurações → Gerenciar site da clínica → Configurar domínio**, o registrador devolve o resultado do domínio informado e alternativas. A confirmação registra um ano, com renovação automática desativada. Os dados do titular são enviados à Cloudflare durante a compra. O banco guarda domínio, valores e estado. A reserva por clínica e domínio é persistida antes do efeito externo. A atualização verifica registro, DNS e HTTPS até vincular o site. A clínica precisa de uma assinatura com o adicional Site, e contas com cupom podem consultar a cotação antes de contratar.

A conta Cloudflare deve ter aceite do contrato do Registrar, meio de pagamento e contato padrão válidos. No SecureString `cloudflare-domains` de produção, acrescente `Cloudflare__RegistrarToken` para as consultas e `Cloudflare__MaximumRegistrationUsd` para autorizar compras até o teto definido. A Cloudflare cobra a conta da plataforma e a Twilio cobra a conta designada. Esses fluxos registram o aceite e o custo do provedor e não debitam um pagamento avulso no Mercado Pago. A homologação usa fixtures e o teto de compras permanece sem valor por padrão.

O CI do PR 189 aprovou 537 testes xUnit, 734 contratos HTTP, 36 contratos de provedores, 12 contratos de WhatsApp, 295 stories estáticas e 27 jornadas Playwright. A API chegou a 99,6% de linhas e 98,3% de ramificações. No frontend alterado, a cobertura foi de 100% de linhas e 95,87% de ramificações. Uma consulta real sem compra confirmou que `teste.com` estava ocupado e que o registrador devolvia preços de alternativas. [PR 189](https://github.com/ZagoXD/modoclinica/pull/189) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47737256281)
