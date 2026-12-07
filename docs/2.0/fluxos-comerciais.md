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
