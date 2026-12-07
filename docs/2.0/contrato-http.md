# Operações HTTP adicionadas na 2.0

As operações abaixo compõem o contrato publicado pela stack local. O callback externo do Mercado Pago só é registrado no modo Teste em dev e exige a assinatura do fornecedor.

| Caso | Operação | Acesso |
| --- | --- | --- |
| V2-01 | `GET /api/v1/clinic/billing/offers` | Catálogo da oferta de teste. |
| V2-02 | `GET /api/v1/clinic/billing/checkout` | Administrador da própria clínica. |
| V2-03 | `POST /api/v1/clinic/billing/checkout` | Administrador da própria clínica, fora do tenant de demonstração. |
| V2-04 | `POST /api/v1/operations/billing/checkouts/{id}/simulate` | Operação, somente com o simulador local. |
| V2-05 | `PUT /api/v1/operations/clinics/{clinicId}/demonstration` | Operação e clínica sintética identificada na configuração. |
| V2-06 | `DELETE /api/v1/operations/clinics/{clinicId}/demonstration` | Operação e clínica sintética identificada na configuração. |
| V2-07 | `GET /api/v1/public/clinic-sites/{hostname}` | Projeção pública de hostname publicado e verificado. |
| V2-08 | `GET /api/v1/clinic/site` | Administrador da própria clínica. |
| V2-09 | `PUT /api/v1/clinic/site/draft` | Administrador da própria clínica com site associado. |
| V2-10 | `POST /api/v1/clinic/site/publication` | Administrador da própria clínica com domínio verificado. |
| V2-11 | `POST /api/v1/clinic/site/rollback` | Administrador da própria clínica com uma publicação anterior. |
| V2-12 | `PUT /api/v1/operations/clinics/{clinicId}/site` | Operação com confirmação controlada de DNS e TLS. |
| V2-13 | `DELETE /api/v1/operations/clinics/{clinicId}/site` | Operação. Remove a verificação e interrompe a publicação. |
| V2-14 | `PUT /api/v1/operations/clinics/{clinicId}/whatsapp` | Operação. Simulador local ou clínica de demonstração autorizada. |
| V2-15 | `GET /api/v1/clinic/whatsapp/activity` | Administração e recepção da própria clínica. |
| V2-49 | `GET /api/v1/clinic/whatsapp/demo-channel` | Administrador da clínica sintética autorizada com concessão vigente. Exibe o número somente quando existe vínculo. |
| V2-50 | `PUT /api/v1/clinic/whatsapp/demo-channel` | Administrador da clínica sintética autorizada com concessão vigente. O primeiro vínculo exige que o número informado corresponda ao autorizado. Pausa e reativação usam a associação existente. |
| V2-51 | `DELETE /api/v1/clinic/whatsapp/demo-channel` | Administrador da clínica sintética autorizada com concessão vigente. Remove a associação e invalida envios ainda em fila. |
| V2-52 | `PUT /api/v1/clinic/site/demo-domain` | Administrador da clínica sintética autorizada com concessão vigente. Vincula somente o hostname reservado e verificado pela operação. |
| V2-53 | `DELETE /api/v1/clinic/site/demo-domain` | Administrador da clínica sintética autorizada com concessão vigente. Remove o vínculo e a publicação da demo, preservando o rascunho. |
| V2-54 | `GET /api/v1/clinic/whatsapp/preferences` | Administrador da própria clínica. Consulta os tipos de aviso desativados. |
| V2-55 | `PUT /api/v1/clinic/whatsapp/preferences` | Administrador da própria clínica com acesso operacional. Aplica a preferência e invalida avisos desativados em fila. |
| V2-56 | `GET /api/v1/clinic/whatsapp/production-lines/quote` | Administrador da clínica autorizada com acesso operacional. Consulta disponibilidade e mensalidade na Twilio. |
| V2-57 | `GET /api/v1/clinic/site/domain-request` | Admin da clínica. Consulta a solicitação atual. Sem solicitação retorna 204. |
| V2-58 | `PUT /api/v1/clinic/site/domain-request` | Admin operacional. Solicita conexão, migração de DNS ou registro assistido. Repetir o mesmo pedido vigente preserva a prova. |
| V2-59 | `POST /api/v1/clinic/site/domain-request/verify` | Admin operacional. Reconsulta TXT exato e, quando houver nameservers atribuídos, a delegação NS. |
| V2-60 | `DELETE /api/v1/clinic/site/domain-request` | Admin operacional. Retira solicitação sem alterar o site publicado ou o registrador. |
| V2-61 | `GET /api/v1/operations/clinics/{clinicId}/site/domain-request` | Operação. Lê a solicitação e a etapa da clínica indicada. |
| V2-62 | `PUT /api/v1/operations/clinics/{clinicId}/site/domain-request/nameservers` | Operação. Registra os nameservers da zona Cloudflare, após prova válida da zona. |
| V2-16 | `POST /api/v1/clinic/billing/quote` | Administrador. Calcula a proposta informativa sem cadastrar assinatura nem cobrar. |
| V2-17 | `GET /api/v1/clinic/billing/profile` | Administrador. Lê o perfil fiscal da própria clínica, quando cadastrado. |
| V2-18 | `PUT /api/v1/clinic/billing/profile` | Administrador. Atualiza o perfil fiscal sem refazer os snapshots de tentativas anteriores. |
| V2-19 | `GET /api/v1/clinic/whatsapp/inbox` | Administração e recepção da própria clínica. Lista as mensagens abertas e não expiradas, em ordem de chegada. |
| V2-20 | `PUT /api/v1/clinic/whatsapp/inbox/{id}/resolve` | Administração e recepção da própria clínica quando a operação está disponível. Marca o item como resolvido de forma idempotente. |
| V2-21 | `POST /api/v1/clinic/billing/checkouts/{id}/cancel` | Administrador da própria clínica no Mercado Pago Teste, fora da demonstração. |
| V2-22 | `GET /api/v1/clinic/whatsapp/line-orders` | Administrador. Consulta suas solicitações de linha simuladas. |
| V2-23 | `POST /api/v1/clinic/whatsapp/line-orders` | Administrador. Solicita cotação simulada para um DDD. |
| V2-24 | `POST /api/v1/clinic/whatsapp/line-orders/{id}/accept` | Administrador. Aceita a versão vigente da cotação local. |
| V2-25 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/line-orders/{id}/quote` | Operação. Publica ou renova cotação simulada. |
| V2-26 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/line-orders/{id}/provision` | Operação. Simula provisionamento após aceite, conferência e limite. |
| V2-27 | `DELETE /api/v1/operations/clinics/{clinicId}/whatsapp/line-orders/{id}` | Operação. Encerra a solicitação local de forma idempotente. Retorna 202 se faltar confirmar a liberação e 204 ao concluir. |
| V2-40 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/line-orders/{id}/reconcile` | Operação. Consulta o registro independente do simulador antes de autorizar nova tentativa. |
| PUB-07 | `GET /api/v1/clinic/site/quotes` | Administrador. Consulta as cotações de domínio da própria clínica. |
| PUB-08 | `POST /api/v1/clinic/site/quotes/{quoteId}/accept` | Administrador fora da demonstração. Registra o aceite da versão vigente. |
| PUB-09 | `POST /api/v1/operations/clinics/{clinicId}/site/quotes` | Operação. Registra nova cotação avulsa para a clínica. |
| PUB-10 | `POST /api/v1/operations/clinics/{clinicId}/site/quotes/{quoteId}/settlement` | Operação. Registra a conferência de uma cobrança avulsa aceita. |
| PUB-11 | `DELETE /api/v1/operations/clinics/{clinicId}/site/quotes/{quoteId}` | Operação. Retira uma cotação sem conciliação. |
| PUB-12 | `GET /api/v1/clinic/site/exits` | Administrador. Histórico de transferências e encerramentos da própria clínica. |
| PUB-13 | `POST /api/v1/clinic/site/exits` | Administrador. Solicita saída e suspende a publicação do hostname. |
| PUB-14 | `GET /api/v1/operations/clinics/{clinicId}/site/exits` | Operação. Consulta pedidos da clínica indicada. |
| PUB-15 | `POST /api/v1/operations/clinics/{clinicId}/site/exits/{id}/complete` | Operação. Confere a referência do registrador e libera a reserva do hostname. |

O cancelamento devolve `202` com `state=pending` e `Location: /api/v1/clinic/billing/checkout` enquanto aguarda confirmação. Repetir a solicitação durante a espera preserva o mesmo trabalho. O cancelamento confirmado devolve `200` com `state=cancelled`. O GET de checkout expõe `cancellationState` como `pending`, `cancelled` ou `review` após uma solicitação. O campo `canCancel=true` indica que o painel pode oferecer o cancelamento ou solicitar nova verificação após `review`. Uma tentativa de outra clínica ou um ambiente fora do modo Teste devolve `404`. Uma tentativa ainda sem vínculo verificável ou uma clínica de demonstração devolve `409`.

Callbacks de status e inbound da Twilio são habilitados em produção exclusivamente para o ensaio configurado, com assinatura, conta, remetente, destinatário e concessão válidos.

A caixa humana classifica texto recebido como `message` e botões de confirmação sem associação inequívoca como `confirmation_review`. No piloto sintético, o contato e o texto ficam cifrados por clínica e expiram em sete dias. Comandos de saída continuam no opt-out. A visualização e a resolução permanecem internas.

## Vínculo assistido de remetente existente

| Caso | Operação | Acesso |
| --- | --- | --- |
| V2-28 | `GET /api/v1/clinic/whatsapp/sender-link` | Administrador. Consulta o estado do último pedido da própria clínica. |
| V2-29 | `POST /api/v1/clinic/whatsapp/sender-link` | Administrador. Registra pedido idempotente com número E.164 e origem `clinic_number` ou `existing_twilio`. |
| V2-30 | `DELETE /api/v1/clinic/whatsapp/sender-link/{id}` | Administrador. Desvinculação idempotente do registro da própria clínica. |
| V2-31 | `GET /api/v1/operations/clinics/{clinicId}/whatsapp/sender-link` | Operação. Consulta o último pedido da clínica identificada. |
| V2-32 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/sender-link/{id}/verify` | Operação. Confirma titularidade contra o fixture independente vinculado à clínica, ao número e à origem. |
| V2-33 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/sender-link/{id}/decision` | Operação. Aprova pedido verificado ou rejeita pedido pendente ou verificado. |

O contrato está habilitado em Development. A leitura retorna uma lista com zero ou um registro. Um pedido idêntico aberto devolve o mesmo identificador. A desvinculação libera outro pedido e preserva a trilha de auditoria. A aprovação local registra a decisão de operação. Cadastro externo, OTP, migração de WABA e alteração dos canais de envio dependem da homologação real.

## Franquia WhatsApp simulada

| Caso | Operação | Acesso |
| --- | --- | --- |
| V2-34 | `GET /api/v1/clinic/whatsapp/quota` | Administração e recepção da própria clínica. Consulta o ciclo vigente e o saldo. |
| V2-35 | `PUT /api/v1/operations/clinics/{clinicId}/whatsapp/quota/account` | Operação. Associa uma subconta sintética exclusiva e altera sua pausa. |
| V2-36 | `PUT /api/v1/operations/clinics/{clinicId}/whatsapp/quota/cycles/{cycleId}` | Operação. Registra ciclo sintético sem sobreposição. |
| V2-37 | `GET /api/v1/operations/clinics/{clinicId}/whatsapp/quota/cycles/{cycleId}` | Operação. Relatório por ciclo e subconta, com custo em milionésimos de dólar. |
| V2-38 | `PUT /api/v1/operations/clinics/{clinicId}/whatsapp/quota/cycles/{cycleId}/deliveries/{jobId}` | Operação. Concilia uma entrega do simulador com resultado, custo e referência sintética. |

Rotas de Development. Um envio aceito ocupa o crédito, ainda que venha a falhar na entrega. Uma recusa definitiva anterior ao aceite libera o crédito. A incerteza mantém o crédito reservado até a conciliação. Operações da demonstração real usam um teto independente de três tentativas.

## Histórico de faturamento

| Caso | Operação | Acesso |
| --- | --- | --- |
| V2-39 | `GET /api/v1/clinic/billing/history` | Administrador da própria clínica. Lista confirmações de pagamento de teste. |

## Documentos da linha e upgrade

| Caso | Operação | Acesso |
| --- | --- | --- |
| V2-63 | `GET /api/v1/clinic/whatsapp/line-orders/{id}/regulatory` | Administrador da clínica do pedido. Consulta estado, sem dados dos documentos. |
| V2-64 | `GET /api/v1/clinic/whatsapp/line-orders/{id}/regulatory/requirements` | Administrador. Consulta os tipos aceitos pela Twilio. |
| V2-65 | `POST /api/v1/clinic/whatsapp/line-orders/{id}/regulatory` | Administrador da clínica do pedido. Envia multipart de até 3 MiB com consentimento e comprovantes. |
| V2-66 | `POST /api/v1/clinic/whatsapp/line-orders/{id}/regulatory/refresh` | Administrador. Atualiza a decisão do fornecedor. |
| V2-67 | `GET /api/v1/clinic/billing/plan-upgrade` | Administrador. Consulta a alteração do contrato. |
| V2-68 | `POST /api/v1/clinic/billing/plan-upgrade` | Administrador do contrato. Confirma a oferta vigente de Solo para Clínica ou inclui o adicional Site no contrato. |
| V2-69 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/line-orders/{id}/commercial-quote` | Operação. Publica oferta comercial numerada, com mensalidade e adesão em BRL. |
| V2-70 | `POST /api/v1/operations/clinics/{clinicId}/whatsapp/line-orders/{id}/purchase` | Operação. Confere aceite vigente, teto comercial e custo do provedor, além da aprovação regulatória. Em resultado incerto consulta a compra pelo número e pedido. |
| V2-71 | `POST /api/v1/clinic/whatsapp/line-orders/quote` | Administrador. Consulta o DDD na Twilio e grava o número e o preço em USD no pedido da clínica. |
| V2-72 | `POST /api/v1/clinic/whatsapp/line-orders/{id}/purchase` | Administrador da clínica. Confirma a versão vigente, com assinatura apta, documentos aprovados e teto de custo. Repete apenas a consulta em compra incerta. |
| V2-73 | `GET /api/v1/clinic/site/registrar/quote` | Administrador. Busca alternativas e confirma disponibilidade, registro e renovação na Cloudflare. |
| V2-74 | `GET /api/v1/clinic/site/registrar/order` | Administrador. Consulta o pedido da clínica, sem dados do titular. |
| V2-75 | `POST /api/v1/clinic/site/registrar/order` | Administrador. Confirma domínio, valores vigentes e titular para comprar um ano, sujeito ao adicional Site e ao teto de custo. |
| V2-76 | `POST /api/v1/clinic/site/registrar/order/refresh` | Administrador. Concilia registro, DNS, certificado e vínculo da clínica sem repetir a compra. |

O checkout aceita `convertCoupon=true` para uma contratação explícita a partir da cortesia. A cortesia deixa de valer após aprovação financeira. Em contratos existentes de teste, a mudança preserva o ID original no provedor e o ciclo já pago. O histórico preserva o valor de cada competência.

O parâmetro opcional `page` começa em 1. O histórico mostra 20 confirmações por página, em ordem decrescente de competência e data de aprovação. A resposta contém `page`, `hasMore` e `entries`. Cada entrada inclui o ID interno do checkout, o plano e o valor do snapshot, a competência, a data em que houve aprovação e a origem de teste. O tenant vem da sessão. A rota não expõe referência do fornecedor, e-mail do comprador, documento fiscal ou dados do cartão.

O checkout devolve `canManagePayment=true` quando a assinatura de teste tem pagamento confirmado, vínculo com o provedor e nenhuma solicitação de cancelamento. O indicador permite oferecer instruções de acesso à conta do Mercado Pago. Ele não confirma troca de cartão.

No caso V2-45, a oferta de teste v2 informa `canCheckout` para cada adicional. O POST de checkout aceita a lista vazia ou `["site"]`. O checkout e o histórico retornam `siteMonthlyCents` quando esse valor integra o snapshot, com `amountCents` representando o total recorrente. Um novo checkout enviado com a versão v1 recebe `409 offer_changed`. Uma tentativa existente com os mesmos dados pode ser retomada sem cobrança ou alteração de preço. O GET de site expõe `publicationAllowed`; a publicação e a reversão exigem a concessão assistida ou a vigência paga do adicional nos ambientes de teste.
