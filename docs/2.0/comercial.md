# Planos, preços e custos da 2.0

Proposta para revisão em 6 de dezembro de 2026. Valores em BRL por clínica, sem compromisso anual. Os adicionais podem ser contratados em ambos os planos. Os limites da 1.0 continuam no catálogo inicial.

| Item | Preço proposto | O que entrega |
| --- | ---: | --- |
| Solo | R$ 79/mês | Até 1 dentista, 1 unidade e 2 logins. |
| Clínica | R$ 149/mês | Até 5 dentistas, 2 unidades e 8 logins. |
| Site | + R$ 49/mês | Um site publicado em layout aprovado, com até um hostname próprio por clínica. Inclui configuração, certificado e hospedagem. |
| WhatsApp 300 | + R$ 59/mês | Um canal operacional e até 300 envios aceitos pelo provedor por ciclo. |
| WhatsApp 800 | + R$ 139/mês | Mesmo canal, com até 800 envios aceitos. |
| Número dedicado Twilio | + R$ 49/mês como referência | Linha contratada pela plataforma, disponível com o adicional WhatsApp e sujeita à cotação. A mensalidade final e qualquer custo inicial são exibidos e aceitos antes da compra. Número trazido pela clínica dispensa essa mensalidade. |
| Registro e renovação de domínio | Cotação à parte, por período | Domínio já registrado pela clínica pode ser conectado sem recompra. Domínio novo é contratado com preço, titular e prazo de renovação explícitos. |

Exemplos de total mensal antes do registro de domínio: Solo + Site = R$ 128. Solo + WhatsApp 300 com número próprio = R$ 138. Solo + Site + WhatsApp 300 com número próprio = R$ 187. A última combinação com linha a R$ 49 totaliza R$ 236.

O catálogo e a proposta da API calculam os valores em centavos pelo plano e pela versão informados. A oferta v2 permite incluir Site na assinatura de teste por R$ 49/mês, somados ao plano em uma única recorrência em BRL. A tentativa grava separadamente o preço do adicional e o total. Uma tentativa v1 já existente continua disponível com o preço original. Uma contratação nova exige confirmação da v2. A proposta calcula combinações com WhatsApp, mas o checkout de teste aceita apenas o plano e Site. Compra, registro, renovação e transferência de domínio não integram essa recorrência.

## Modelo escolhido

O piloto vende **mensalidade fixa com franquia** e separa a locação de linha. Por mensagem pós-paga exigiria conciliar tráfego de entrada, categorias da Meta, câmbio, ajustes, faturas e inadimplência para cada clínica. O modelo ilimitado transferiria todo esse risco para a plataforma. A franquia permite mostrar o total antes da adesão e suspender apenas novos envios ao atingir o teto. Medir o custo variável desde o primeiro dia para calibrar preço e margem. Pacotes avulsos e excedentes pós-pagos ficam fora da 2.0. A clínica pode subir de faixa para o próximo ciclo ou operar manualmente até renovar.

- Uma cobrança recorrente no Mercado Pago reúne plano, adicionais mensais e locação confirmada. Variações mantêm recibo com linhas separadas no painel. A plataforma absorve a taxa contratada do gateway. Preço, moeda e versão da oferta são fixados no pedido e na fatura. Cadastro de domínio e outras despesas avulsas, quando aprovados, têm cotação e cobrança separadas e rastreáveis. Não incluir avulsos na próxima mensalidade por padrão.
- A franquia conta cada envio operacional aceito pela Twilio, uma vez por evento, inclusive se a entrega falhar depois. Uma falha recusada antes da aceitação libera a reserva, sem mascarar custos de processamento na conciliação. Entradas não descontam franquia do cliente, mas entram no custo da plataforma. Respostas manuais pelo painel contam como envio. Sem saldo acumulado ou excedente automático.
- O ciclo da franquia abre quando a parcela correspondente é aprovada. Em carência pode-se consumir o saldo remanescente do ciclo anterior, sem crédito antecipado. Alertas a 80% e 100%. Atingido o teto, parar automações e mostrar ação manual no painel. Respostas recebidas continuam visíveis. Se houver pico anormal de entrada ou custo, a operação pode pausar o canal e avisar a clínica. Os demais recursos do SaaS continuam disponíveis conforme a assinatura.
- Teto técnico por clínica e no agregado, reserva transacional por mensagem, limites por consulta e destinatário, e disjuntor de conta. Dev começa com simulador. O ensaio real com o remetente Luma WA pode tentar até três envios ao único destinatário autorizado, de acordo com o teto aprovado. Nenhuma compra de número ocorre nessa prova.

## Vigência do adicional Site

O pagamento confirmado do total da oferta com Site dá vigência a partir do ciclo validado e até a data da parcela seguinte, com a carência de sete dias do plano. Parcelas tardias não encurtam a vigência. Pagamento do plano sem Site não prolonga o adicional. Ao vencer a carência, preservar o rascunho e a última revisão e retirar a projeção pública até nova aprovação. A confirmação exige o total gravado e o ciclo correspondente no simulador ou no Mercado Pago Teste.

A migração preserva a publicação assistida dos pares de clínica e hostname que já publicaram `clinica-piloto.modoclinica.com` e `clinica.pokenathso.com.br`. Essa concessão termina se o domínio for substituído ou formalmente liberado. O acesso público continua condicionado à verificação vigente de DNS/TLS, à publicação e à situação da assinatura. Novas ofertas de teste só concedem acesso no simulador ou em dev. O fixture de desenvolvimento local usa uma lista explícita de hosts assistidos para ensaios de domínio.

## Cotação assistida de domínio

No piloto, a operação registra o hostname canônico, o tipo de serviço, o registrador, o período em meses e o valor avulso em centavos de real. Cada versão vale por sete dias. O painel da clínica mostra as condições e a administração aceita explicitamente uma única versão. Uma nova cotação substitui apenas a oferta em aberto. Cotação aceita exige conciliação ou retirada auditada antes de outra emissão.

A conciliação registra a referência única e o valor conferido pela operação após o aceite. Ela preserva a versão, o ator e as datas da proposta e do aceite. O piloto de teste não faz pagamento, compra ou alteração de DNS nessa etapa. Para registro, conciliar a cobrança avulsa antes de vincular o novo hostname. Para renovação, conferir o vínculo antes de propor, aceitar e conciliar. Registro e renovação ficam separados da assinatura mensal.

## Modelo de custos e revisão

A Twilio lista US$ 0,005 por mensagem enviada ou recebida, mais os custos de template da Meta quando aplicáveis. Categoria, país do destinatário, janela de atendimento, falhas e demais tarifas mudam a conta. A tabela de voz da Twilio lista número local brasileiro a US$ 4,25/mês, sujeito a estoque, condições do número e requisitos cadastrais. Esse preço de linha não confirma elegibilidade para OTP ou WhatsApp. [WhatsApp Twilio](https://www.twilio.com/en-us/whatsapp/pricing) · [Números no Brasil](https://www.twilio.com/en-us/voice/pricing/br) · [Tarifas Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)

Hipóteses de planejamento, sem valor de cotação: câmbio efetivo de R$ 6/US$, US$ 0,015 por envio no cenário de referência, US$ 0,020 no cenário de estresse, US$ 0,005 por entrada e 0,5 entrada por envio. Taxa de gateway ilustrativa de 5%, a substituir pela taxa de Assinaturas da conta; nenhum valor da tabela de Link de Pagamento é tratado como taxa contratada. A premissa de custo por mensagem deve ser atualizada com a planilha Meta e a fatura Twilio antes da venda.

| Consumo no teto | Twilio + Meta estimado | Depois de taxa simulada e mensageria |
| --- | ---: | ---: |
| WhatsApp 300, referência | R$ 31,50 | R$ 24,55 de R$ 59 |
| WhatsApp 300, estresse | R$ 40,50 | R$ 15,55 de R$ 59 |
| WhatsApp 800, referência | R$ 84,00 | R$ 48,05 de R$ 139 |
| WhatsApp 800, estresse | R$ 108,00 | R$ 24,05 de R$ 139 |
| Linha a US$ 4,25/mês | R$ 25,50 | R$ 21,05 de R$ 49 |

Os saldos da tabela precedem impostos, infraestrutura, atendimento, registro de domínio e chargebacks. Medir mensalmente receita bruta, taxa, tributos, inadimplência, estornos, cancelamento, mensagens aceitas e entregues, custo efetivo por tenant, pico de entrada, ativação de remetentes e horas de suporte. Conciliação de uso por subconta com a fatura da Twilio e, quando disponível, com preço por mensagem. Investigar custos sem atribuição sem repassá-los à clínica. Se a margem de contribuição real do adicional ficar abaixo de 25% por dois ciclos ou o cenário de estresse ficar negativo após impostos e suporte, recalcular franquia ou preço de novas ofertas. Mudanças futuras exigem preço explícito, aviso e aceite para assinaturas existentes.
