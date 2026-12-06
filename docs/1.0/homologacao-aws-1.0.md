# Homologação da 1.0 na AWS

Escopo inicial em Ohio, na conta de plano Free, com ambientes separados e homologação com dados sintéticos. Os sites de dev e produção são acessíveis publicamente. O painel exige a sessão do aplicativo. O piloto com dados reais exige decisão registrada pelos responsáveis da operação e do tratamento.

Decisão do responsável pelo projeto em 5 de dezembro de 2026: manter o piloto com dados sintéticos e permanecer no plano AWS Free. O cronograma de uso de dados reais permanece dependente de aceite futuro das partes responsáveis.

## Arquitetura e tratamento

| Fornecedor | Tratamento na 1.0 | Região ou escopo observado | Evidência e decisão pendente |
| --- | --- | --- | --- |
| AWS | Aplicação, PostgreSQL, credenciais, logs operacionais e backups | Ohio (`us-east-2`), Estados Unidos | Confirmar aprovação da localização e mecanismo aplicável à transferência antes de dados reais. |
| Cloudflare | DNS, TLS, encaminhamento pelo Tunnel e metadados do perímetro | Rede do fornecedor | Confirmar contrato de tratamento, suboperadores, retenção e condições de transferência. |
| Lettermint | E-mail e texto das mensagens transacionais, status de entrega e devoluções | Processamento de dados de e-mail na União Europeia segundo o contrato do fornecedor. | Homologação com destinatários de simulação. Revisão da topologia completa permanece no aceite do piloto. [Inventário](operacao-lgpd-piloto.md#fornecedores) |
| GitHub | Código, CI, resultados de testes e deployments | Serviço gerenciado | Restringir evidências públicas a dados sintéticos, sem relatórios sensíveis, tokens ou credenciais. |

Os papéis, bases por finalidade, tabela de retenção para dados reais, identificação pública e canal de atendimento devem ser aprovados pelos responsáveis. O inventário detalha os fluxos, os fornecedores, os critérios de abertura e o exercício de incidente. O runbook registra retenção sintética, RPO e RTO. [Operação de privacidade](operacao-lgpd-piloto.md) · [Recuperação AWS](../runbook-restauracao-aws.md)

## Ensaios e evidências

| Fluxo | Exercício | Evidência a registrar |
| --- | --- | --- |
| Perímetro e sessão | Validar certificado, HTTP para HTTPS, www, acesso público ao site, exigência de sessão em rotas privadas, mesma origem, cache e cookies | Hosts, códigos de resposta, atributos e versão. |
| E-mail transacional | Enviar para endereços do simulador e confirmar convite, recuperação, aviso e devolução. Validar expiração, reuso e revogação de sessão. | Eventos e correlação por outbox_id, sem corpo ou link de recuperação. |
| Backup e chaves | Gerar o par de backups, restaurar num destino isolado, comparar contagens e verificar leitura de dado protegido. | Timestamp, cifragem, resultado de restauração, RPO/RTO e descarte do destino. |
| Pedido de titular | Simular solicitação, conferir identidade, requerer autorização pela clínica, gerar exportação e confirmar uso único da entrega. | ID sintético do caso, responsável, eventos de auditoria e decisão de descarte. |
| Incidente | Simular um alerta de vazamento com dados sintéticos e percorrer triagem, contenção, contato do controlador, registro e decisão sobre notificação. | Registro de simulação, papéis, momento em que identificaram o incidente, critérios e canais, sem transmitir comunicação de incidente real. [Canal oficial ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis) |

### Evidências registradas em 5 de dezembro de 2026

| Controle | Verificação |
| --- | --- |
| Implantação | Merge na main disparou [dev](https://github.com/ZagoXD/modoclinica/actions/runs/47574038754). [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47574645536) foi acionada manualmente com a mesma versão e promoveu os digests de dev. |
| Rollback e alerta | Em dev, uma falha injetada no primeiro smoke acionou o rollback, manteve o registro da versão anterior e recuperou a prontidão. O CloudWatch registrou a transição sintética do alarme em dev. |
| Perímetro | HTTPS válido, TLS mínimo 1.2, HSTS de um dia, 401 para acesso anônimo e 200 com a autenticação de homologação em ambos os hosts. O `www` devolveu 301 com o caminho e a query preservados. Sessão de mesma origem com cookies Secure, HttpOnly, SameSite=Strict e respostas sem cache. |
| E-mails | Convite, recuperação, confirmação de troca e devolução simulada observados em ambos os ambientes. O resgate foi de uso único, revogou a sessão anterior e o token expirado foi rejeitado em prod. A credencial anterior foi revogada e as chaves de envio foram separadas por ambiente. |
| Banco e chaves | Backups cifrados foram produzidos em buckets segregados e restaurados em contêineres isolados. O MFA de uma conta sintética voltou a funcionar com o segredo protegido restaurado. Medições de 93 s em dev e 89 s em prod, com ponto de recuperação nas cópias geradas pelo ensaio. O timer opera diariamente às 04:15 UTC. |
| Direitos do titular | Dois tenants e dois registros do mesmo titular por clínica foram usados para verificar rejeição entre clínicas, verificação de identidade e download de uso único. Os perfis usados no ensaio original foram desativados. A repetição em stack local isolada passou em 47 contratos `GV_` com PostgreSQL real. |

Após os ensaios iniciais, a senha de homologação da borda foi retirada dos dois hosts. A landing e o login retornaram HTTP 200. A API de sessão retornou HTTP 401 quando acessada sem login. A restrição de dev a IPs determinados fica para uma etapa futura.

Pendências para a abertura a dados reais incluem completar a matriz ASVS e corrigir os achados, além de aprovar a recuperação para o volume real, os responsáveis, o canal e o tratamento contratual e internacional. A homologação continua com dados sintéticos.

## Matriz ASVS

Na revisão de 5 de dezembro de 2026, a regra geral de redirecionamento HTTP foi substituída por regras de borda seletivas. O Cloudflare recusou `/api` e `/api/v1/version` em HTTP com status 403 e sem redirecionamento em dev, produção e no alias `www`. A página `/login` continuou com redirecionamento 301 para HTTPS e preservou a query. A API respondeu 200 por HTTPS em dev e produção. O plano da zona permaneceu gratuito. [Controle ASVS 4.1.2](asvs-5-0-0-matriz-implantacao.csv) · [Regras HTTPS da Cloudflare](https://developers.cloudflare.com/use-cases/solutions/encrypt-all-keep-site-secure/)

A [matriz por requisito](asvs-5-0-0-matriz-implantacao.csv) enumera os 345 identificadores da distribuição ASVS 5.0.0, incluindo 70 de nível 1, 183 de nível 2 e 92 de nível 3 para seleção por risco. A matriz usa as colunas de aplicabilidade, estados por ambiente e evidência. A aprovação depende dos resultados registrados individualmente e de justificativa para itens inaplicáveis, conforme o [plano ASVS](../asvs-5-modoclinica.md). [Arquivos oficiais OWASP](https://asvs.owasp.org/downloads/)

### TLS entre frontend, API e PostgreSQL

Na release `0fb1aa4c7465294a4a8dd6108e597ea5e09361f9`, dev e produção negociaram TLS 1.3 nos dois saltos. O frontend verificou a CA e o nome `api`. O Npgsql usou `VerifyFull` para `postgres` e todas as conexões TCP da aplicação observadas apareceram com TLS em `pg_stat_ssl`. As CAs eram distintas e as chaves das CAs estavam restritas a root.

O smoke de deploy recusou conexões sem a CA, com nome inesperado e em claro nos dois saltos. O PostgreSQL confirmou TLS ativo, mínimo TLS 1.2 e regra de rejeição a TCP sem TLS. As consultas públicas de versão, planos e sessão anônima retornaram 200, 200 e 401. O `pg_dump --schema-only` continuou funcionando pelo socket local. [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47582527282) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47582991110) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47583229465)

### TLS entre Cloudflare Tunnel e frontend

Em 5 de dezembro de 2026, a release `6d057e4fe1126a4c04fce67e97c8911a6ef50b58` ativou HTTPS até o frontend. Os túneis de dev e produção ficaram saudáveis com a configuração remota v3. As rotas apontam para `https://frontend:3443`, com nome `frontend`, CA montada no conector e `noTLSVerify: false`.

Nos dois ambientes, a sondagem da origem na rede Docker negociou TLS 1.3 com certificado e nome verificados. Os testes recusaram a conexão sem a CA ou com nome incorreto. Após a troca de rota, removemos o arquivo de migração e confirmamos a recusa de conexões na porta HTTP 3000. Landing, login, versão e planos responderam 200 pelo domínio público. A sessão anônima respondeu 401. Os logins sintéticos de administrador e operador também passaram em dev. AWS e Cloudflare permaneceram nos planos gratuitos. [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47585233612) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47585553010)

Os dois saltos HTTP entre serviços internos agora exigem TLS, o que atende ao requisito v5.0.0-12.3.3 para a topologia homologada. O Cloudflare adiciona a CA de origem ao conjunto padrão do conector. A revisão de confiança restrita do requisito v5.0.0-12.3.4 e a avaliação dos demais controles permanecem abertas. [Parâmetros de origem](https://developers.cloudflare.com/tunnel/reference/origin-parameters/) · [Configuração e rotação](../../infra/aws/README.md#tls-da-origem-frontend-api-e-postgresql)

A revisão de perímetro registrou HTTPS com certificado validado e TLS 1.2, redirecionamento HTTP, CSP com nonce na página de login, sessão anônima com HTTP 401 e `Cache-Control: no-store` e OpenAPI público com HTTP 404 em dev e prod. Ambos os security groups têm zero regras de entrada. A política de runtime tem apenas `s3:PutObject` para os prefixos dos backups. Referências de execução anteriores à melhoria de backup: [dev](https://github.com/ZagoXD/modoclinica/actions/runs/47577939917) e [prod](https://github.com/ZagoXD/modoclinica/actions/runs/47578143828).

O recorte de nível 3 já selecionado prioriza credenciais privilegiadas, validade do MFA, revogação, autorização de objetos, custódia de chaves, minimização e trilha de falhas. O resultado de cada controle selecionado exige sua própria verificação. OIDC de deploy permanece sob revisão de infraestrutura. A aplicação usa sessões opacas e não implementa login OAuth nem WebRTC nesta versão. [Plano ASVS](../asvs-5-modoclinica.md)

## Decisões de encerramento

| Issues | Decisão e motivo |
| --- | --- |
| PRD-04 e PRD-04.2 | Encerrar a homologação sintética de recuperação. A gravação separada do manifesto permite rejeitar pares incompletos e a restauração em destino descartável protege as bases em operação. As metas adotadas usam o timer e o volume atuais. [Runbook](../runbook-restauracao-aws.md) |
| PRD-05, PRD-05.1 e PRD-05.2 | TLS verificado entre Cloudflare Tunnel, frontend, API e PostgreSQL em dev e produção. O aceite integral permanece aberto pelos demais requisitos e pela revisão do conjunto de confiança do conector. [Matriz ASVS](asvs-5-0-0-matriz-implantacao.csv) |
| PRD-06, PRD-06.1 e PRD-06.2 | Manter o piloto sintético e a abertura real em aberto. A captação pública na AWS fica suspensa para evitar tratamento de contatos antes de validar a finalidade, retenção e canal. O cadastro de clínicas em produção fica suspenso. A aprovação exige responsáveis nominados, contratos e ensaio com confirmação de entrega, além dos controles técnicos. [Operação de privacidade](operacao-lgpd-piloto.md) |

## Cabeçalhos e TLS públicos

Em 5 de dezembro de 2026, ampliamos o HSTS de um dia para 365 dias e ativamos `includeSubDomains` na zona Cloudflare Free. Conferimos o cabeçalho HTTPS no domínio principal, em dev e em `www`, incluindo páginas e respostas da API. Mantivemos o preload desabilitado para que a política não dependa de listas incorporadas aos navegadores. As rotas da aplicação verificadas também apresentaram `nosniff` e `no-referrer`.

TLS 1.2 e 1.3 foram aceitos com cadeia pública válida nos três hosts. TLS 1.3 foi negociado por padrão e TLS 1.0 e 1.1 foram recusados. O preflight de origem externa não recebeu permissão CORS. A API recusou a escrita de sessão sem o cabeçalho exigido. [Configuração HSTS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/http-strict-transport-security/) · [Matriz ASVS](asvs-5-0-0-matriz-implantacao.csv)

A regra de resposta `modoclinica_api_csp` na Cloudflare adiciona CSP a respostas JSON HTTPS de `/api/v1/` que chegarem à borda sem esse cabeçalho. Conferimos a versão da API com HTTP 200, sessão anônima com HTTP 401 e preservação do nonce do Next.js na página de login nos dois ambientes. [Regras de cabeçalho de resposta](https://developers.cloudflare.com/rules/transform/response-header-modification/)

## Ensaio de clínicas fictícias nos ambientes implantados

Em 5 de dezembro de 2026, a versão `9c3af3a459526761adf11040aa7575130d3499a9` recebeu duas clínicas descartáveis por ambiente, com dois dentistas da mesma clínica e três fichas fictícias. Conferimos a recusa de uma sessão anônima, os papéis de administrador, dentista e recepção, a exigência de MFA privilegiado em produção e a separação dos pacientes por clínica e por dentista.

O ensaio confirmou a verificação de identidade antes da exportação, o download de uso único, o encerramento do protocolo e a trilha de auditoria. A consulta após a limpeza registrou zero clínicas, contas, pacientes e entradas de auditoria do ensaio nos dois ambientes. O provisionamento ficou desabilitado em produção. A versão ensaiada manteve a sessão anterior válida após um novo login. O contrato de regressão ID_09 registra essa falha e exige revogação no servidor.

A correção entrou em `5263ddb0eccffedaf9f4a592062d5bcf8386d7df`. Em dev e produção, um novo login com sessão ativa revogou a sessão anterior. O teste também confirmou revogação após renovação e logout, recusa de uso e renovação após inatividade ou expiração e revogação de duas sessões após desativação do usuário. O download da exportação informou o nome `exportacao-{id}.json` em `Content-Disposition` e `Cache-Control: no-store`. O reteste removeu os cadastros descartáveis e confirmou ausência de registros residuais do ensaio nos dois ambientes. [PR 151](https://github.com/ZagoXD/modoclinica/pull/151) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47589138861) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47589594190) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47589922867)

## Reteste de cookie e links de acesso

No PR 154, a sessão publicada ganhou o prefixo `__Host-`. Nos ensaios públicos de dev e produção, login e renovação emitiram o cookie com `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/` e sem `Domain`. O logout revogou a sessão, o nome legado foi recusado e a limpeza removeu a clínica e a conta sintéticas. [PR 154](https://github.com/ZagoXD/modoclinica/pull/154) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47592022950) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47592639191)

No PR 155, o token dos novos links de convite e redefinição passou para o fragmento da URL. A suíte Playwright de 26 jornadas e as 187 stories estáticas passaram no CI. O reteste com convite fictício no navegador verificou que a requisição da página não envia o fragmento, a API só recebe o token no corpo do POST, a interface limpa a URL no sucesso e o token usado é recusado. O teste não envia e-mail porque o link é preparado para a conta fictícia no próprio ensaio. [PR 155](https://github.com/ZagoXD/modoclinica/pull/155) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47592672670) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47593141177) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47593381173)

## Expurgo e configuração de runtime

Na release `075edf0f5be6eed967d7606ec29f9bc97967477f`, o timer de expurgo estava ativo nos dois ambientes. A execução controlada removeu uma sessão, um link de redefinição e uma exportação vencidos, preservando a sessão e a exportação válidas e os dois protocolos sintéticos. A limpeza removeu os registros de teste. O CI executou os contratos de governança com PostgreSQL. [PR 157](https://github.com/ZagoXD/modoclinica/pull/157) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47594212523) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47594649148) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47594987539)

Nos dois ambientes, a inspeção dos artefatos de frontend e da API confirmou ausência de diretórios `.git` e `.svn` em `/app`. Next.js e ASP.NET Core operavam em modo de produção, o PostgreSQL registrava mensagens a partir de `warning` e o Cloudflare Tunnel usava o comando padrão de execução, sem opções de depuração. As origens públicas retornaram HTTP 404 para os índices de diretórios, o OpenAPI e as rotas internas de saúde verificadas. [Critérios ASVS V13.4](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x22-V13-Configuration.md#v134-unintended-information-leakage)

## Troca de senha e política de origem

A release `c169ed020230872e4921a9f2bd9137b8a3b0dfa9` passou pelo CI e pelos testes de troca de senha com contas fictícias nos dois ambientes. A API recusou a senha atual incorreta e uma senha contextual fraca. Após a troca, a segunda sessão e a senha anterior perderam acesso e o novo login funcionou. Os testes removeram as contas usadas. [PR 158](https://github.com/ZagoXD/modoclinica/pull/158) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47595211313) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47595788645) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47596101521)

Em produção, um administrador fictício recebeu o desafio MFA. A API recusou o código do intervalo anterior e aceitou o do intervalo atual. Em dev foi confirmada a exceção de MFA para o ambiente sintético. Os testes unitários cobriram os limites da janela e a rejeição da prova de origem incorreta. A inspeção verificou a correspondência das chaves de frontend e API e a restrição do Resend a `resend.dev` em ambos os ambientes, sem registrar os valores das chaves. Após a limpeza, produção tinha zero clínicas, contas, pacientes e registros de auditoria. O provisionamento continuou desabilitado e a conta AWS permaneceu no plano Free.

Na release `e1ac4d060d84f5dc6614f232ec5571e4ace8504b`, a troca autenticada passou a enfileirar o aviso ao titular na mesma transação. O contrato com Mailpit confirmou entrega única e ausência das senhas no texto. Em dev e produção, o aviso de uma conta de teste do domínio `resend.dev` saiu da fila após a troca e a conta foi removida. Esse ensaio verifica a aceitação do envio pelo simulador do provedor. [PR 159](https://github.com/ZagoXD/modoclinica/pull/159) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47595977065) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47596524949) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47596778266) · [Simulador Resend](https://resend.com/docs/dashboard/emails/send-test-emails)

## Limite de requisição, senhas comprometidas e migração de e-mail

Na release `c4efcd0e68f1115d8c15a11409d792c02dc3d622`, a rota pública de recuperação aceitou um corpo JSON de 256 KiB e retornou HTTP 413 com um byte adicional nos dois ambientes. O contrato local também conferiu o limite no Kestrel com PostgreSQL e comprovou que a rejeição não gravou o paciente. [PR 161](https://github.com/ZagoXD/modoclinica/pull/161)

Com Lettermint ativo e restrito a `lettermint.dev`, a solicitação de recuperação dos dois ambientes gerou um link e esvaziou a fila de envio para o simulador. O ensaio preparou um token descartável para verificar o consumo pelo servidor sem ler o corpo da mensagem no fornecedor. A API recusou a senha comprometida e preservou a sessão e o link, aceitou a senha válida, recusou o reuso e revogou a sessão anterior. Os contratos em CI também cobrem convite e troca autenticada. A limpeza retirou as clínicas do ensaio e a consulta confirmou produção sem clínicas, contas, pacientes ou agendamentos. [PR 163](https://github.com/ZagoXD/modoclinica/pull/163) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47599319785) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47599725842) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47600003892)

## MFA de todos os perfis e lista de destinos do proxy

Na release `3041581dcefa078279115870be655c594de28fe5`, recepção e dentista passaram pelo desafio TOTP em produção, a sessão sem prova de MFA não pôde acessar ou renovar, e a sessão renovada após o segundo fator manteve acesso. Em dev, os perfis sintéticos continuaram no fluxo acordado sem MFA. Os registros dos ensaios foram removidos. Nos dois hosts, `chronyd` estava ativo e sincronizado ao Amazon Time Sync Service. O proxy validou a origem interna do deploy, e os testes unitários comprovaram falha sem encaminhamento para destinos fora da lista. A política de saída do host continua na ASVS-03. [PR 164](https://github.com/ZagoXD/modoclinica/pull/164) · [CI](https://github.com/ZagoXD/modoclinica/actions/runs/47599807999) · [Dev](https://github.com/ZagoXD/modoclinica/actions/runs/47600247991) · [Produção](https://github.com/ZagoXD/modoclinica/actions/runs/47600529460)
