# Operação de privacidade da 1.0

Decisão de 5 de dezembro de 2026 — homologação exclusivamente com dados sintéticos. A landing e o login ficam públicos. A aplicação restringe o acesso a dados às sessões e aos papéis autorizados. Esta decisão impede a abertura do piloto real enquanto os critérios abaixo estiverem pendentes. [Critérios LGPD](lgpd-modoclinica.md) · [Homologação](homologacao-aws-1.0.md)

## Responsável e canal de privacidade

O responsável pelo Modo Clínica e pela decisão de abertura do piloto é Gustavo Luiz Conceicao Zago, titular da empresa 64.406.839 GUSTAVO LUIZ CONCEICAO ZAGO (Gustavo Dev), CNPJ 64.406.839/0001-07. O canal informado para privacidade é `skyziinxd@gmail.com`. A identidade do controlador dos dados de atendimento e o tratamento das solicitações de cada clínica serão definidos no contrato. No ensaio, as clínicas participantes são fictícias.

O e-mail de simulação `MC-LGPD-SIM-001` foi enviado ao canal indicado e localizado na caixa de entrada em 5 de dezembro de 2026. A mensagem usou dados fictícios. Ainda falta exercitar a resposta a um pedido de titular e a comunicação interna de incidente com os papéis designados.

## Inventário para revisão

| Finalidade | Dados, origem e acessos | Responsabilidade a formalizar para dados reais | Retenção e descarte |
| --- | --- | --- | --- |
| Interesse comercial | A versão local exercita um formulário com nome, clínica e e-mail. Na AWS, a homologação mantém a captação fechada. O acesso da operação à lista usa perfil próprio e o e-mail é cifrado no banco. | Modo Clínica como provável controladora dessa finalidade. Qualificar a base, o aviso e o canal antes de habilitar a coleta. | Nenhum registro encontrado em dev e prod na verificação operacional de 5 de dezembro. Definir retenção e descarte antes da abertura. |
| Contas e recuperação | E-mail, nome, função e vínculo informados pela clínica ou pela operação. A API guarda hash de senha, sessões, tokens de recuperação e segredo MFA protegido. O envio transacional recebe o e-mail e a mensagem indispensável. | Clínica para gestão de sua equipe e Modo Clínica para segurança de suas próprias contas de plataforma. Validar o papel e a base legal para cada finalidade contratual e de segurança. | Sessão de até oito horas com expiração após 30 minutos de inatividade. Links e códigos conforme o contrato de autenticação. Definir expurgo do cadastro, trilha, fila e eventos do provedor. |
| Agenda, contatos, notas e convênios | Dados informados pela clínica sobre pacientes, responsáveis e dentistas. Consultar só a partir dos papéis e dos vínculos aplicáveis. Tratar agenda e notas odontológicas como sensíveis quando revelarem informação de saúde. | Clínica como controladora do atendimento e Modo Clínica como operadora das instruções contratuais. A clínica deve validar base dos arts. 7º e 11 conforme o dado e a finalidade, além do procedimento para menores. | Definir prazos por categoria e fundamento, exceções de guarda e procedimento de descarte. Ausência de regra aprovada impede importação. |
| Direitos do titular e suporte | Protocolo, verificação mínima, vínculos, decisões, exportação temporária e trilhas de suporte. A clínica valida a solicitação. A operação atende pedido de suporte autorizado, por tempo limitado e com auditoria. | A clínica decide pedidos sobre sua operação. Modo Clínica responde aos pedidos relativos a tratamentos próprios e apoia a execução contratual. | Link de exportação de uso único. Definir guarda de protocolos e prazos de exceções. Eliminar o arquivo da estação após a entrega e verificar o descarte no ambiente. |
| Operação e recuperação | Metadados de acesso, erros, auditoria, cópias do PostgreSQL e das chaves. A operação técnica usa acesso restrito. As evidências públicas usam somente dados sintéticos ou agregados. | Modo Clínica mantém a operação sob a política e o contrato aplicáveis. Definir responsáveis pela custódia, incidentes e retomada. | Logs de infraestrutura e backups com retenção AWS de 14 dias para homologação. Prazos reais de auditoria, backups, restauração e reaplicação de exclusões exigem aprovação. |

Referência para bases, direitos, segurança e transferência. [Texto vigente da LGPD](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [Resolução ANPD nº 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024)

## Fornecedores

| Fornecedor | Evidência e condição para dados reais |
| --- | --- |
| AWS | EC2, SSM, CloudWatch, S3 e ECR operam em Ohio. Identificar as exceções de tratamento por serviço e registrar o mecanismo de transferência aplicável à conta e aos dados. [Documentação AWS sobre tratamento regional](https://docs.aws.amazon.com/whitepapers/latest/navigating-gdpr-compliance/in-summary.html) |
| Cloudflare | Termina TLS na borda e encaminha o tráfego pelo Tunnel. O plano Free não tem a configuração de regionalização de processamento do Data Localization Suite. Confirmar os locais e suboperadores do plano contratado e a cobertura contratual para as transferências. [Aditivo do cliente Cloudflare](https://www.cloudflare.com/en-ca/cloudflare-customer-dpa/) · [Disponibilidade do Data Localization Suite](https://developers.cloudflare.com/data-localization/) |
| Resend | Segundo o fornecedor, a região do domínio controla o envio. O conteúdo, os registros de entrega e os dados da conta ficam nos EUA. No plano Free, conteúdo e logs de e-mail ficam 30 dias. O fornecedor não assina as cláusulas-padrão da ANPD. Antes de usar endereços reais no fluxo de recuperação, comprovar mecanismo válido para essas transferências ou substituir o fornecedor. [Política de retenção e transferências da Resend](https://resend.com/security/gdpr/) · [Suboperadores](https://resend.com/legal/subprocessors) |
| Google Gmail | A caixa informada recebe mensagens e protocolos de privacidade. A política do fornecedor prevê tratamento em servidores fora do país de origem. Limitar o conteúdo do ensaio ao protocolo fictício. Antes do piloto real, aprovar o canal para os dados de contato e definir um meio autorizado para entregar exportações, sem anexar fichas ao e-mail de triagem. [Política de privacidade do Google](https://policies.google.com/privacy?hl=pt-BR) |
| GitHub | O repositório é público. Somente código e evidências sanitizadas de CI e deploy devem entrar no histórico. Avaliar o plano e os termos da conta se algum tratamento adicional vier a ser incluído. [Escopo da lista de suboperadores](https://docs.github.com/en/site-policy/privacy-policies/github-subprocessors) |

## Exercício de mesa INC-SINT-01

| Etapa | Situação simulada e decisão |
| --- | --- |
| Detecção | A operação recebe um alerta simulado de acesso indevido a uma exportação, registra a ciência, preserva a trilha em destino restrito e delimita a clínica e o período. |
| Contenção | A operação encerra a sessão associada e bloqueia a exportação afetada. O exercício cobre confirmação do download pela trilha, expiração e ausência de promessas sobre o que ainda está sob investigação. |
| Escalonamento | A operação repassa o registro ao papel de controlador da clínica em até 24 h como meta operacional. O contato e o recebimento são representados no exercício por registros simulados. |
| Decisão | Como hipótese, uma exportação odontológica de dados reais acessada por terceiro pode causar risco relevante. O controlador avalia o caso e, se o critério se confirmar, comunica ANPD e titulares no prazo aplicável. O exercício não transmite comunicações. |
| Encerramento | Registrar evidências, horários, responsáveis, critério de comunicação e medidas corretivas. Reavaliar sessões e trilhas antes de retomar a operação. Repetir com os responsáveis e canais oficiais antes do piloto real. |

Para incidentes sujeitos à comunicação, a regra geral é três dias úteis a partir da ciência pelo controlador de que o incidente afetou dados pessoais. Os prazos e critérios do regulamento aplicável devem constar do registro. [Canal e orientação oficial da ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis)

## Ensaio de direitos

O ensaio original na AWS usou dois tenants e dois vínculos do mesmo titular. Verificou isolamento, identidade e descarga única da exportação. Na repetição com PostgreSQL real em stack descartável, `python backend-dotnet/tests/run_stack.py --port 18240 http -v -k GV_` verificou 47 casos, incluindo verificação anterior à resolução, exportação expirada e revogação de suporte. O destino e seus volumes foram descartados. A comprovação de entrega por canal oficial exige o ensaio com o controlador designado. [Evidência da AWS](homologacao-aws-1.0.md)

O ensaio de 5 de dezembro em dev e produção também verificou a sequência de abertura, identificação, exportação e resolução, com trilha de auditoria e descarte dos cadastros de teste. O retorno foi validado pelo cliente de teste da API. A resposta pelo canal oficial e o escalonamento do incidente aos responsáveis continuam como etapas operacionais. [Ensaio AWS](homologacao-aws-1.0.md#ensaio-de-clínicas-fictícias-nos-ambientes-implantados)

## Condições de abertura

- Identificar controlador, operador e os responsáveis nominados pela aplicação, pelas clínicas e pela resposta a incidentes. Publicar o aviso de privacidade e testar o canal do titular com prova de recebimento e resposta.
- Aprovar bases, menores, contrato de tratamento, acesso operacional, prazos de retenção, descarte, fornecedores e mecanismo de transferências.
- Repetir pedido de titular e incidente com os responsáveis oficiais. Registrar protocolo, decisão e evidência de entrega por canal autorizado.
- Concluir o aceite de controles ASVS e recuperação para a topologia real. Registrar a decisão de abertura no issue principal antes de habilitar provisionamento de clínicas em produção.
