# Backlog de publicação da Modo Clínica 1.0

O [milestone de produção](https://github.com/ZagoXD/modoclinica/milestone/2) organiza as seis issues principais e suas tarefas. Cada tarefa tem objetivo, escopo, dependências e critérios de aceite no GitHub. O [aceite local](aceite-local-modoclinica-1.0.md) registra o que já foi demonstrado em desenvolvimento.

## Ambientes

| Configuração | Desenvolvimento AWS | Produção AWS |
| --- | --- | --- |
| Host | `https://dev.modoclinica.com` | `https://modoclinica.com` |
| Gatilho de deploy | Automático após merge na `main` (`push` na branch) | Manual no GitHub Actions (`workflow_dispatch`) |
| Dados e acesso | Dados sintéticos e site acessível. Restrição por IP prevista para uma etapa futura. | Site público. Dados reais após o aceite PRD-06, perfis nominativos e MFA para perfis privilegiados. |
| `App__PublicOrigin` da API | `https://dev.modoclinica.com` | `https://modoclinica.com` |
| `MODO_PUBLIC_SITE_URL` do frontend | Vazia para manter noindex | `https://modoclinica.com` na publicação |
| E-mails | Lettermint com envios limitados a `lettermint.dev` e parâmetro SSM de dev | Lettermint com envios limitados a `lettermint.dev`, parâmetro SSM de produção e links do host público |
| Banco, key ring e segredos da API | Recursos e chaves de dev | Recursos e chaves de prod |
| Tráfego de `www` | — | Redireciona para o domínio principal com caminho e query |

Em ambos os ambientes, o navegador chama `/api/v1` na mesma origem. O frontend Next.js encaminha para a API C# por rede privada. A API lê e grava no PostgreSQL privado. As chaves do ASP.NET Data Protection persistem entre deploys e réplicas do mesmo ambiente. O Mailpit continua como transporte da stack local.

## Ponto de partida verificado

- O GitHub protege a `main` com revisão por PR e checks de build, formatação, testes de API e navegador. Identidade OIDC, papéis de deploy e aprovação por ambiente fazem parte da PRD-01.
- A zona Cloudflare e o certificado Universal constam como ativos. O apex e o `www` ainda resolvem para o destino de estacionamento e estão em DNS-only. O host `dev` aguarda o destino AWS. O modo TLS atual da zona é Full, com Full (strict) previsto após validar os certificados das origens.
- O domínio de envio consta como verificado no Resend e o transporte foi testado com contas sintéticas no [PR #121](https://github.com/ZagoXD/modoclinica/pull/121). A evidência local complementa a homologação de entrega pelo site implantado em cada ambiente.

## Topologia de homologação no plano Free

A AWS hospeda a aplicação e a Cloudflare administra o DNS público e a borda HTTPS. A decisão da PRD-01.1 para homologação sintética usa duas instâncias EC2 ARM64 em Ohio (`us-east-2`), uma por ambiente. Elas usam ECR para as imagens, Systems Manager e SecureString para configuração, CloudWatch para logs e S3 para os backups segregados. O PostgreSQL opera em rede interna e o key ring persiste em EBS cifrado, com cópia em bucket próprio. A AWS limita este uso ao saldo e à validade do plano Free. [Infraestrutura AWS](../../infra/aws/README.md) · [Plano AWS Free](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)

Preferir contas AWS separadas para dev e prod. Se a primeira fase usar a conta Touch Grass Later para os dois ambientes, registrar a decisão e separar rede, banco, funções de execução e deploy, key ring, segredos, logs e backups. O deploy automatizado usa identidade federada do GitHub restrita ao repositório e ao ambiente. O acesso humano usa uma identidade nominativa com MFA e permissões por função. [Separação de ambientes na AWS](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/sec_securely_operate_multi_accounts.html)

Cada ambiente usa um Cloudflare Tunnel próprio, iniciado pelo host, e a instância não aceita portas de entrada. Validar HTTPS público, conexão cifrada do Tunnel, redirecionamento www e autenticação do painel. Preservar os registros de envio do Lettermint em DNS-only. [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)

## Sequência de implantação

1. Confirmar conta, acesso humano e papéis, inventariar recursos e aprovar topologia, segregação e custo. Preparar a matriz ASVS e o inventário LGPD em paralelo.
2. Implantar dev com dados sintéticos. Validar versões, migrações, rollback, isolamento do banco, DNS, TLS e sessão da aplicação.
3. Homologar no dev o fluxo de e-mails, a recuperação de banco e chaves, o perímetro, os controles ASVS e a operação de privacidade.
4. Disparar manualmente o workflow de prod com o SHA aprovado em dev. Validar a origem AWS. Publicar apex e www e executar smoke com dados sintéticos no ambiente final.
5. Registrar um aceite por ambiente com versão, responsáveis, evidências, falhas e decisão. Liberar dados reais após o aceite de segurança, backup e privacidade.

## Política de deploy

- **Dev**. O merge na `main` dispara o workflow automático pelo evento `push`. O workflow publica as imagens da versão, roda as migrações do ambiente, atualiza `dev.modoclinica.com` e registra o resultado do smoke e os digests do frontend e da API para aquele SHA.
- **Produção**. A partir de **Actions → Deploy produção → Run workflow**, quem tiver acesso informa um SHA que já passou pelo deploy e pelo smoke de dev. O workflow, acionado exclusivamente por `workflow_dispatch`, usa o ambiente GitHub `prod` e promove os digests registrados em dev. Uma versão que ainda não passou em dev é rejeitada antes de qualquer alteração em produção. O histórico registra quem iniciou a promoção, a versão, o smoke e a referência para rollback.
- Os workflows usam papéis OIDC separados para `dev` e `prod` e serializam os deploys por ambiente. Os checks de abertura do piloto continuam nas tarefas de homologação. [Gatilhos do GitHub Actions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) · [Ambientes no GitHub Actions](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

## Tarefas

| Principal | Tarefa | Entrega |
| --- | --- | --- |
| [#51](https://github.com/ZagoXD/modoclinica/issues/51) | [PRD-01.1](https://github.com/ZagoXD/modoclinica/issues/122) | Validar conta AWS, acessos e decisões de topologia |
| [#51](https://github.com/ZagoXD/modoclinica/issues/51) | [PRD-01.2](https://github.com/ZagoXD/modoclinica/issues/124) | Provisionar dev e validar a operação da stack |
| [#51](https://github.com/ZagoXD/modoclinica/issues/51) | [PRD-01.3](https://github.com/ZagoXD/modoclinica/issues/123) | Promover a mesma versão para produção |
| [#52](https://github.com/ZagoXD/modoclinica/issues/52) | [PRD-02.1](https://github.com/ZagoXD/modoclinica/issues/125) | Conectar DNS e TLS para dev e produção |
| [#52](https://github.com/ZagoXD/modoclinica/issues/52) | [PRD-02.2](https://github.com/ZagoXD/modoclinica/issues/127) | Validar proxy de mesma origem e perímetro |
| [#50](https://github.com/ZagoXD/modoclinica/issues/50) | [PRD-03.1](https://github.com/ZagoXD/modoclinica/issues/126) | Configurar segredos e remetentes do Resend por ambiente |
| [#50](https://github.com/ZagoXD/modoclinica/issues/50) | [PRD-03.2](https://github.com/ZagoXD/modoclinica/issues/128) | Homologar entrega e recuperação de acesso na AWS |
| [#53](https://github.com/ZagoXD/modoclinica/issues/53) | [PRD-04.1](https://github.com/ZagoXD/modoclinica/issues/129) | Proteger backups do PostgreSQL e chaves da aplicação |
| [#53](https://github.com/ZagoXD/modoclinica/issues/53) | [PRD-04.2](https://github.com/ZagoXD/modoclinica/issues/130) | Executar restauração isolada e medir RPO/RTO |
| [#54](https://github.com/ZagoXD/modoclinica/issues/54) | [PRD-05.1](https://github.com/ZagoXD/modoclinica/issues/132) | Preparar matriz ASVS 5.0.0 do ambiente AWS |
| [#54](https://github.com/ZagoXD/modoclinica/issues/54) | [PRD-05.2](https://github.com/ZagoXD/modoclinica/issues/131) | Executar a homologação de segurança e retestar correções |
| [#55](https://github.com/ZagoXD/modoclinica/issues/55) | [PRD-06.1](https://github.com/ZagoXD/modoclinica/issues/133) | Revisar inventário, fornecedores e documentação LGPD |
| [#55](https://github.com/ZagoXD/modoclinica/issues/55) | [PRD-06.2](https://github.com/ZagoXD/modoclinica/issues/134) | Simular direitos e incidentes e decidir a abertura do piloto |

Os ensaios de segurança seguem a [matriz ASVS 5.0.0](../asvs-5-modoclinica.md) e os de privacidade seguem os [critérios LGPD](../lgpd-modoclinica.md). Publicar evidências sanitizadas no GitHub e manter identificadores de conta, permissões detalhadas, relatórios sensíveis e segredos em armazenamento de acesso restrito.

O [runbook de recuperação](../runbook-restauracao-aws.md) define as metas da homologação sintética. O [registro de privacidade](operacao-lgpd-piloto.md) documenta o inventário revisado, o ensaio de incidente e as condições que mantêm bloqueado o piloto com dados reais.

O detalhamento técnico de #54 e #131 está no [backlog de remediação ASVS](backlog-asvs-modoclinica-1.0.md). A prospecção comercial pode avançar com apresentações e demonstrações em dados fictícios na arquitetura atual. A revisão contratual para tratamento de dados reais permanece no aceite de privacidade. A migração do transporte de e-mail tem validação própria.

## Aceites em aberto

| Issue | Condição para fechamento |
| --- | --- |
| [#54](https://github.com/ZagoXD/modoclinica/issues/54) | Completar a verificação dos requisitos aplicáveis e selecionados na matriz ASVS e registrar o aceite da release. |
| [#131](https://github.com/ZagoXD/modoclinica/issues/131) | Corrigir os achados bloqueantes da matriz e retestar dev e produção com dados fictícios na release aprovada. |
| [#133](https://github.com/ZagoXD/modoclinica/issues/133) | Registrar os instrumentos aplicáveis aos fornecedores e aprovar a decisão de tratamento para as contas e os serviços adotados. Gustavo abre os chamados de AWS e Cloudflare. |
| [#55](https://github.com/ZagoXD/modoclinica/issues/55) | Registrar a decisão de abertura após o aceite de segurança e privacidade. Até a aprovação, o provisionamento de produção segue desabilitado. |
