# Publicação AWS da Modo Clínica

`environment.yaml` provisiona um ambiente por stack em Ohio. Os ambientes têm VPC, instância EC2 ARM64, volume cifrado, papéis IAM, parâmetros SSM e logs separados. A instância recebe IPv4 para saída e o security group não recebe conexões de entrada. A Cloudflare publica cada host por um Tunnel dedicado. PostgreSQL fica na rede Docker interna, e o navegador acessa a API pela origem do Next.js.

## TLS da origem, frontend, API e PostgreSQL

- Cada instância gera uma CA própria no EBS cifrado. A chave da CA fica acessível apenas a root no host. Cada servidor recebe a própria chave e seu certificado com o nome DNS interno. A API recebe somente a CA pública para autenticar o PostgreSQL. O frontend confia somente na CA do ambiente para a conexão HTTPS interna.
- O frontend usa `https://api:8443` e Kestrel não abre uma porta HTTP para a API na AWS. O cliente Npgsql usa `VerifyFull` com a CA interna e o nome `postgres`. O PostgreSQL rejeita conexões TCP em claro. Os comandos locais de operação e backup continuam usando o socket Unix.
- O Cloudflare Tunnel usa `https://frontend:3443` com SNI `frontend`, `noTLSVerify: false` e a CA montada em `/etc/cloudflared/origin-ca.crt`. O Next.js atende diretamente em HTTPS. O deploy testa CA, nome e ausência de HTTP na origem. Em falha no smoke, o rollback reaplica as imagens anteriores com o transporte protegido. [Cloudflare](https://developers.cloudflare.com/tunnel/reference/origin-parameters/) · [Kestrel](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/servers/kestrel/endpoints?view=aspnetcore-10.0) · [Npgsql](https://www.npgsql.org/doc/security.html) · [PostgreSQL](https://www.postgresql.org/docs/16/ssl-tcp.html)

Os certificados de serviço duram 365 dias. Um deploy renova os que tiverem menos de 30 dias de validade. A cada revisão mensal, a operação deve verificar as datas com `openssl x509 -enddate -noout -in /opt/modoclinica/tls/api/server.crt` e repetir para `frontend/server.crt`, `postgres/server.crt` e `ca.crt`. Se não houver release prevista próxima da renovação, disparar o deploy existente para o ambiente. A CA dura dez anos e o deploy bloqueia nova emissão quando restam 90 dias. Planejar sua substituição com antecedência e reinstalar a confiança de clientes e servidores na mesma janela. As chaves TLS são separadas das chaves de proteção de dados e podem ser reemitidas em uma nova instância. Nenhum serviço AWS adicional é usado.

Para migrar uma rota legada que ainda aponta para HTTP, pode-se criar temporariamente o arquivo `/opt/modoclinica/tls/frontend/allow-http` antes do deploy. Confirme HTTPS na origem e configure a rota do Tunnel. Depois do smoke público, remova o arquivo e reinicie o frontend. A ausência desse arquivo é o padrão de produção e dev, inclusive em hosts novos.

A topologia serve ao período de homologação com dados sintéticos e orçamento zero. O workflow aceita somente o plano AWS Free ativo e as instâncias são `t4g.small` elegíveis ao Free Tier com créditos de CPU em modo Standard. A conta Free tem validade e saldo finito. Verifique esse estado antes de manter os dois ambientes ligados. [AWS Free Tier](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)

## Parâmetros operacionais

- GitHub Environments `dev` e `prod` limitados a `main`, cada um com `AWS_DEPLOY_ROLE` e `AWS_INSTANCE_ID`. A autenticação usa OIDC com o subject imutável do repositório e o ambiente exato.
- Credenciais de banco, Tunnel e Resend ficam em parâmetros SSM SecureString separados por ambiente. A role da instância só lê a configuração do seu ambiente. O Tunnel encaminha o hostname diretamente para `http://frontend:3000` na rede Docker. A landing e a página de login são públicas. O painel e as operações privadas da API exigem a sessão do aplicativo.
- Merge na `main` publica imagens ARM64 com tags imutáveis por SHA e registra os digests aprovados pelo smoke de dev. O workflow manual de produção recupera os mesmos digests com base no SHA informado.
- A recuperação automática do deploy volta às imagens anteriores se o smoke falhar. Migrações devem ser retrocompatíveis com a versão anterior. Alterações irreversíveis exigem exercício de restauração antes da promoção.
- O timer diário `modoclinica-backup.timer` grava o dump e as chaves em buckets S3 separados, cifrados e com bloqueio de acesso público. Use o [runbook de restauração](../../docs/runbook-restauracao-aws.md) para escolher um par completo e verificar sua integridade. A retenção de 14 dias vale para a homologação sintética.
- O provisionamento de clínicas fica habilitado em dev e desabilitado em produção durante a homologação sintética. O site público e a página de login estão disponíveis nos dois ambientes.
- Em `dev.modoclinica.com`, administrador e operador usam e-mail e senha enquanto o ambiente trabalha com dados sintéticos. A exceção exige configuração explícita e a origem exata de dev. Os testes locais e a produção continuam exigindo MFA para esses perfis.
- Os alarmes de status da EC2 ficam no CloudWatch por ambiente. Durante a decisão por homologação sintética, a transição de estado pode ser conferida no histórico do alarme. Os resultados de deploy e rollback ficam nas execuções do GitHub Actions.

Confira o [backlog de publicação](../../docs/backlog-publicacao-modoclinica-1.0.md) para os critérios de homologação e abertura a dados reais.
