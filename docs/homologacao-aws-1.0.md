# Homologação da 1.0 na AWS

Escopo inicial em Ohio, na conta de plano Free, com ambientes separados e homologação com dados sintéticos. Os sites de dev e produção são acessíveis publicamente. O painel exige a sessão do aplicativo. O piloto com dados reais exige decisão registrada pelos responsáveis da operação e do tratamento.

Decisão do responsável pelo projeto em 5 de dezembro de 2026: manter o piloto com dados sintéticos e permanecer no plano AWS Free. O cronograma de uso de dados reais permanece dependente de aceite futuro das partes responsáveis.

## Arquitetura e tratamento

| Fornecedor | Tratamento na 1.0 | Região ou escopo observado | Evidência e decisão pendente |
| --- | --- | --- | --- |
| AWS | Aplicação, PostgreSQL, credenciais, logs operacionais e backups | Ohio (`us-east-2`), Estados Unidos | Confirmar aprovação da localização e mecanismo aplicável à transferência antes de dados reais. |
| Cloudflare | DNS, TLS, encaminhamento pelo Tunnel e metadados do perímetro | Rede do fornecedor | Confirmar contrato de tratamento, suboperadores, retenção e condições de transferência. |
| Resend | E-mail e texto das mensagens transacionais, status de entrega e devoluções | Domínio de envio identificado como `sa-east-1` no Resend | Confirmar contrato, suboperadores, locais de tratamento e retenção dos eventos. |
| GitHub | Código, CI, resultados de testes e deployments | Serviço gerenciado | Restringir evidências públicas a dados sintéticos, sem relatórios sensíveis, tokens ou credenciais. |

Os papéis, bases por finalidade, tabela de retenção para dados reais, identificação pública e canal de atendimento devem ser aprovados pelos responsáveis. O inventário detalha os fluxos, os fornecedores, os critérios de abertura e o exercício de incidente. O runbook registra retenção sintética, RPO e RTO. [Operação de privacidade](operacao-lgpd-piloto.md) · [Recuperação AWS](runbook-restauracao-aws.md)

## Ensaios e evidências

| Fluxo | Exercício | Evidência a registrar |
| --- | --- | --- |
| Perímetro e sessão | Validar certificado, HTTP para HTTPS, www, acesso público ao site, exigência de sessão em rotas privadas, mesma origem, cache e cookies | Hosts, códigos de resposta, atributos e versão. |
| Resend | Enviar para endereços do simulador e confirmar convite, recuperação, aviso e devolução. Validar expiração, reuso e revogação de sessão. | Eventos e correlação por outbox_id, sem corpo ou link de recuperação. |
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

A [matriz por requisito](asvs-5-0-0-matriz-implantacao.csv) enumera os 345 identificadores da distribuição ASVS 5.0.0, incluindo 70 de nível 1, 183 de nível 2 e 92 de nível 3 para seleção por risco. A matriz usa as colunas de aplicabilidade, estados por ambiente e evidência. A aprovação depende dos resultados registrados individualmente e de justificativa para itens inaplicáveis, conforme o [plano ASVS](asvs-5-modoclinica.md). [Arquivos oficiais OWASP](https://asvs.owasp.org/downloads/)

A borda HTTPS e o Tunnel cifram o tráfego externo. Os saltos internos entre contêineres usam redes Docker distintas e permanecem na mesma instância. Os requisitos ASVS de comunicação interna cifrada continuam em avaliação e bloqueiam um aceite integral até a correção ou decisão formal de aplicabilidade.

Na release `6e13bb2c81d704d882c5852c8e3a09f8dcd43ad8`, o frontend configurado apontava para `http://api:8080` e o PostgreSQL reportou `ssl=off`. Nenhuma das sete conexões da aplicação em dev ou da conexão em produção usava TLS no momento da medição. A proposta para o próximo ensaio é usar certificados privados segregados por ambiente, nomes internos verificados pelos clientes e rotação com sobreposição de confiança. O teste de aceite deve confirmar que um certificado inválido ou a ausência de TLS causam falha nos saltos aplicáveis.

A revisão de perímetro registrou HTTPS com certificado validado e TLS 1.2, redirecionamento HTTP, CSP com nonce na página de login, sessão anônima com HTTP 401 e `Cache-Control: no-store` e OpenAPI público com HTTP 404 em dev e prod. Ambos os security groups têm zero regras de entrada. A política de runtime tem apenas `s3:PutObject` para os prefixos dos backups. Referências de execução anteriores à melhoria de backup: [dev](https://github.com/ZagoXD/modoclinica/actions/runs/47577939917) e [prod](https://github.com/ZagoXD/modoclinica/actions/runs/47578143828).

O recorte de nível 3 já selecionado prioriza credenciais privilegiadas, validade do MFA, revogação, autorização de objetos, custódia de chaves, minimização e trilha de falhas. O resultado de cada controle selecionado exige sua própria verificação. OIDC de deploy permanece sob revisão de infraestrutura. A aplicação usa sessões opacas e não implementa login OAuth nem WebRTC nesta versão. [Plano ASVS](asvs-5-modoclinica.md)

## Decisões de encerramento

| Issues | Decisão e motivo |
| --- | --- |
| PRD-04 e PRD-04.2 | Encerrar a homologação sintética de recuperação. A gravação separada do manifesto permite rejeitar pares incompletos e a restauração em destino descartável protege as bases em operação. As metas adotadas usam o timer e o volume atuais. [Runbook](runbook-restauracao-aws.md) |
| PRD-05, PRD-05.1 e PRD-05.2 | Manter o aceite em aberto. A matriz ainda tem itens pendentes e o tráfego interno depende de isolamento Docker. Antes de dados reais, exigir TLS com verificação do certificado para o banco e para as comunicações HTTP internas e retestar os saltos. O controle de perímetro serve como evidência complementar. [Matriz ASVS](asvs-5-0-0-matriz-implantacao.csv) |
| PRD-06, PRD-06.1 e PRD-06.2 | Manter o piloto sintético e a abertura real em aberto. A captação pública na AWS fica suspensa para evitar tratamento de contatos antes de validar a finalidade, retenção e canal. O cadastro de clínicas em produção fica suspenso. A aprovação exige responsáveis nominados, contratos e ensaio com confirmação de entrega, além dos controles técnicos. [Operação de privacidade](operacao-lgpd-piloto.md) |
