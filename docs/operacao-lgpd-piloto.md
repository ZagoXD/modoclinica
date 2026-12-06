# Operação de privacidade da 1.0

Decisão de 5 de dezembro de 2026 — homologação exclusivamente com dados sintéticos. A landing e o login ficam públicos. A aplicação restringe o acesso a dados às sessões e aos papéis autorizados. Esta decisão impede a abertura do piloto real enquanto os critérios abaixo estiverem pendentes. [Critérios LGPD](lgpd-modoclinica.md) · [Homologação](homologacao-aws-1.0.md)

## Responsável e canal de privacidade

O responsável pelo Modo Clínica e pela decisão de abertura do piloto é Gustavo Luiz Conceicao Zago, titular da empresa 64.406.839 GUSTAVO LUIZ CONCEICAO ZAGO (Gustavo Dev), CNPJ 64.406.839/0001-07. O canal informado para privacidade é `skyziinxd@gmail.com`. A identidade do controlador dos dados de atendimento e o tratamento das solicitações de cada clínica serão definidos no contrato. No ensaio, as clínicas participantes são fictícias.

O e-mail de simulação `MC-LGPD-SIM-001` foi enviado ao canal indicado e localizado na caixa de entrada em 5 de dezembro de 2026. A instrução na mensagem pedia a devolução do protocolo pela conversa do projeto. Gustavo devolveu o protocolo nessa conversa e assumiu a coordenação de incidentes do Modo Clínica, incluindo recebimento do alerta, escalonamento e autorização das comunicações da operação. A confirmação comprova a entrega desse aviso sintético ao canal informado.

## Inventário para revisão

| Finalidade | Dados, origem e acessos | Responsabilidade a formalizar para dados reais | Retenção e descarte |
| --- | --- | --- | --- |
| Navegação pública e proteção da borda | A Cloudflare recebe requisições HTTPS, incluindo endereços IP e metadados técnicos. A landing e a página de login são públicas. Logs operacionais da AWS registram dados técnicos para diagnóstico. | A operação define a finalidade de disponibilizar e proteger o site. Revisar a base e a retenção por camada e manter a coleta de interesse desabilitada na homologação. | A AWS confirmou 14 dias para os logs operacionais de dev e produção. Avaliar separadamente o conjunto de registros de acesso sujeito à guarda legal. |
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

Decisão de implantação. Manter o uso clínico da topologia AWS em Ohio, Cloudflare e Resend restrito à homologação sintética. Para liberar o fluxo de clientes, exigir instrumento aplicável aos dados, serviços, partes e transferências da conta efetiva. Como o Resend declara que não adota as cláusulas-padrão da ANPD, a operação deve validar outro mecanismo permitido para o fluxo efetivo ou contratar um fornecedor com cobertura demonstrada. O critério de seleção inclui dupla verificação de país de armazenamento e subprocessamento, prazo de descarte, desligamento de rastreamento de links e teste de recuperação com um destinatário de ensaio. Esta decisão evita usar o país de roteamento como prova de armazenamento ou transferência. [Resolução nº 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024) · [Resend](https://resend.com/security/gdpr/)

## Exercício de mesa INC-SINT-01

| Etapa | Situação simulada e decisão |
| --- | --- |
| Detecção | A operação recebe um alerta simulado de acesso indevido a uma exportação, registra a ciência, preserva a trilha em destino restrito e delimita a clínica e o período. |
| Contenção | A operação encerra a sessão associada e bloqueia a exportação afetada. O exercício cobre confirmação do download pela trilha, expiração e ausência de promessas sobre o que ainda está sob investigação. |
| Escalonamento | Gustavo recebe o alerta como responsável pela operação. A operação informa sem demora injustificada a clínica controladora pelos contatos registrados no contrato. A meta interna de registro e escalação é de até 24 h. O recebimento pela clínica fictícia é representado no exercício. |
| Decisão | Como hipótese, uma exportação odontológica de dados reais acessada por terceiro pode causar risco relevante. O controlador avalia o caso e, se o critério se confirmar, comunica ANPD e titulares no prazo aplicável. O exercício não transmite comunicações. |
| Encerramento | Registrar evidências, horários, responsáveis, critério de comunicação e medidas corretivas. Reavaliar sessões e trilhas antes de retomar a operação. Antes da entrada de uma clínica real, identificar seu contato responsável, canal seguro e forma de confirmação do recebimento. |

Para incidentes sujeitos à comunicação, a regra geral é três dias úteis a partir da ciência pelo controlador de que o incidente afetou dados pessoais. Os prazos e critérios do regulamento aplicável devem constar do registro. [Canal e orientação oficial da ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis)

## Ensaio de direitos

O ensaio original na AWS usou dois tenants e dois vínculos do mesmo titular. Verificou isolamento, identidade e descarga única da exportação. Na repetição com PostgreSQL real em stack descartável, `python backend-dotnet/tests/run_stack.py --port 18240 http -v -k GV_` verificou 47 casos, incluindo verificação anterior à resolução, exportação expirada e revogação de suporte. O destino e seus volumes foram descartados. A comprovação de entrega por canal oficial exige o ensaio com o controlador designado. [Evidência da AWS](homologacao-aws-1.0.md)

O ensaio de 5 de dezembro em dev e produção também verificou a sequência de abertura, identificação, exportação e resolução, com trilha de auditoria e descarte dos cadastros de teste. O cliente de teste da API recebeu a exportação. A devolução do protocolo `MC-LGPD-SIM-001` completou a prova de comunicação da simulação. O exercício de mesa identificou Gustavo como responsável da operação e representou a clínica controladora por um papel fictício. A repetição dos 47 contratos GV confirmou isolamento, rejeição de exportação vencida e revogação de suporte em sessão existente. [Ensaio AWS](homologacao-aws-1.0.md#ensaio-de-clínicas-fictícias-nos-ambientes-implantados)

## Política de retenção e descarte para a abertura

Os prazos abaixo são decisões operacionais para configurar e verificar antes do primeiro dado pessoal de cliente. As obrigações legais e as instruções documentadas do controlador prevalecem sobre prazos propostos pela operação. O provisionamento público permanece desabilitado durante a homologação.

| Registro | Regra proposta e motivo | Aplicação |
| --- | --- | --- |
| Interesse comercial | Manter captação fechada durante a homologação. Quando ativada com finalidade e aviso definidos, descartar em 90 dias após o último contato, salvo vínculo contratual ou retenção fundamentada. | Habilitar junto com a rotina de expurgo e forma de oposição ou retirada, conforme a base definida. |
| Sessões, convites e recuperação | Encerrar sessões pelo limite de 30 minutos de inatividade e oito horas de duração total. Consumir links uma vez e limitar sua validade pela finalidade. Expurgar artefatos expirados da base ativa e comprovantes com segredos. | O bloqueio de sessões e links vencidos está implementado. Confirmar expurgo de linhas expiradas e filas nos dois ambientes antes da abertura. |
| Contas de equipe, pacientes, notas e agenda | A clínica define a guarda por finalidade e manda suspender, devolver ou descartar o registro. Na saída, usar até 30 dias para disponibilizar exportação acordada. Após a confirmação da entrega ou vencimento da janela, excluir conforme instrução e exceções registradas. | Registrar controlador e responsável, instrução de guarda, data de exclusão e exceções. Submeter histórico com conteúdo clínico a análise própria. |
| Protocolo de titular e suporte | Guardar evidência mínima de recebimento, decisão, confirmação de entrega e data por 12 meses após encerramento, sujeito a exceção fundamentada. Eliminar o arquivo temporário de exportação após uso único ou expiração. | A trilha retém protocolo e eventos. Validar descarte do arquivo na estação e rotina de expurgo do protocolo fechado. |
| Backups e logs operacionais | Backups e logs operacionais da homologação expiram em 14 dias. Separar registros de acesso sujeitos a guarda legal dos logs de diagnóstico. | Antes de disponibilizar o serviço comercial, verificar incidência do art. 15 do Marco Civil e implementar guarda de seis meses para a categoria aplicável. Restaurar em destino isolado e reaplicar exclusões antes de expor a base. |
| Incidentes reais com dados pessoais | Manter registro por pelo menos cinco anos, inclusive quando a comunicação for dispensada, respeitando hipóteses de prazo maior. | Guardar o registro em área restrita com justificativa, cronologia e comprovantes, usando conteúdo mínimo. |

[Marco Civil da Internet, art. 15](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm) · [Resolução ANPD nº 15/2024](https://bibliotecadigital.mj.gov.br/bitstream/1/12879/2/RES_ANPD_2024_15.html)

A verificação de configuração confirmou que os dois buckets de cada ambiente para banco e chaves têm cifragem SSE-S3, bloqueio completo de acesso público e regra de expiração de 14 dias. Os grupos CloudWatch dos dois ambientes têm retenção de 14 dias. A [homologação AWS](homologacao-aws-1.0.md) guarda a evidência da restauração anterior em ambiente isolado.

## Decisão de abertura

Gustavo confirmou a responsabilidade de incidentes e autorizou preparar e implementar os controles conforme o inventário. A decisão para a implantação atual é manter somente dados sintéticos. O resultado da homologação técnica, do retorno do protocolo e do exercício de mesa sustenta esse modo de operação. A migração para atendimento de clientes depende do aceite ASVS, do mecanismo válido de transferência para a topologia e os fornecedores efetivos e do anexo de tratamento aprovado por clínica.

Para contas da plataforma e execução do serviço, registrar a base contratual quando aplicável e documentar separadamente os controles de segurança e obrigações legais. Para dados odontológicos, a clínica registra a hipótese aplicável do art. 11 e a finalidade antes de importar. Para menores, documentar o melhor interesse e a verificação da representação conforme a finalidade e a base. O contrato deve fixar as instruções da clínica, a trilha e os limites do suporte, a guarda, o descarte, os suboperadores, a cooperação em pedidos e o escalonamento de incidentes.

## Condições de abertura

- Identificar controlador, operador e os responsáveis nominados pela aplicação, pelas clínicas e pela resposta a incidentes. Publicar o aviso de privacidade e testar o canal do titular com prova de recebimento e resposta.
- Aprovar bases, menores, contrato de tratamento, acesso operacional, prazos de retenção, descarte, fornecedores e mecanismo de transferências.
- Repetir pedido de titular e incidente com os responsáveis oficiais. Registrar protocolo, decisão e evidência de entrega por canal autorizado.
- Concluir o aceite de controles ASVS e recuperação para a topologia real. Registrar a decisão de abertura no issue principal antes de habilitar provisionamento de clínicas em produção.
