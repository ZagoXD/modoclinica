# Homologação da 1.0 na AWS

Escopo inicial em Ohio, na conta de plano Free, com ambientes separados e dados sintéticos. Produção técnica usa o domínio principal com autenticação de homologação durante a avaliação. O piloto com dados reais exige decisão registrada pelos responsáveis da operação e do tratamento.

Decisão do responsável pelo projeto em 5 de dezembro de 2026: manter o piloto com dados sintéticos e permanecer no plano AWS Free. O cronograma de uso de dados reais permanece dependente de aceite futuro das partes responsáveis.

## Arquitetura e tratamento

| Fornecedor | Tratamento na 1.0 | Região ou escopo observado | Evidência e decisão pendente |
| --- | --- | --- | --- |
| AWS | Aplicação, PostgreSQL, credenciais, logs operacionais e backups | Ohio (`us-east-2`), Estados Unidos | Confirmar aprovação da localização e mecanismo aplicável à transferência antes de dados reais. |
| Cloudflare | DNS, TLS, encaminhamento pelo Tunnel e metadados do perímetro | Rede do fornecedor | Confirmar contrato de tratamento, suboperadores, retenção e condições de transferência. |
| Resend | E-mail e texto das mensagens transacionais, status de entrega e devoluções | Domínio de envio identificado como `sa-east-1` no Resend | Confirmar contrato, suboperadores, locais de tratamento e retenção dos eventos. |
| GitHub | Código, CI, resultados de testes e deployments | Serviço gerenciado | Restringir evidências públicas a dados sintéticos, sem relatórios sensíveis, tokens ou credenciais. |

Os papéis, bases por finalidade, tabela de retenção para dados reais, identificação pública e canal de atendimento devem ser definidos e aprovados pelos responsáveis. Os 14 dias dos backups representam configuração da homologação, sujeita à política aprovada para o piloto. [LGPD e critérios do projeto](lgpd-modoclinica.md) · [Transferência internacional segundo a ANPD](https://www.gov.br/anpd/pt-br/assuntos/transferencia-internacional-de-dados)

## Ensaios e evidências

| Fluxo | Exercício | Evidência a registrar |
| --- | --- | --- |
| Perímetro e sessão | Validar certificado, HTTP para HTTPS, www, bloqueio ao acesso anônimo da homologação, mesma origem, cache e cookies | Hosts, códigos de resposta, atributos e versão. |
| Resend | Enviar para endereços do simulador e confirmar convite, recuperação, aviso e devolução. Validar expiração, reuso e revogação de sessão. | Eventos e correlação por outbox_id, sem corpo ou link de recuperação. |
| Backup e chaves | Gerar o par de backups, restaurar num destino isolado, comparar contagens e verificar leitura de dado protegido. | Timestamp, cifragem, resultado de restauração, RPO/RTO e descarte do destino. |
| Pedido de titular | Simular solicitação, conferir identidade, requerer autorização pela clínica, gerar exportação e confirmar uso único da entrega. | ID sintético do caso, responsável, eventos de auditoria e decisão de descarte. |
| Incidente | Simular um alerta de vazamento com dados sintéticos e percorrer triagem, contenção, contato do controlador, registro e decisão sobre notificação. | Registro de simulação, papéis, momento em que identificaram o incidente, critérios e canais, sem transmitir comunicação de incidente real. [Canal oficial ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis) |

## Matriz ASVS

A [matriz por requisito](asvs-5-0-0-matriz-implantacao.csv) enumera os 345 identificadores da distribuição ASVS 5.0.0, incluindo 70 de nível 1, 183 de nível 2 e 92 de nível 3 para seleção por risco. A matriz usa as colunas de aplicabilidade, estados por ambiente e evidência. A aprovação depende dos resultados registrados individualmente e de justificativa para itens inaplicáveis, conforme o [plano ASVS](asvs-5-modoclinica.md). [Arquivos oficiais OWASP](https://asvs.owasp.org/downloads/)

A borda HTTPS e o Tunnel cifram o tráfego externo. Os saltos internos entre contêineres usam redes Docker distintas e permanecem na mesma instância. Os requisitos ASVS de comunicação interna cifrada continuam em avaliação e bloqueiam um aceite integral até a correção ou decisão formal de aplicabilidade.
