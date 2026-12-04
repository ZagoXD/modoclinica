# Backend ASP.NET Core do OdontoMais

A API da 1.0 usa um PostgreSQL próprio. A configuração do Django continua disponível para referência de contrato.

A partir da raiz, execute docker compose -f compose.dotnet.yml up -d --build. Abra http://localhost:8080/health/ready para checar PostgreSQL e http://localhost:8080/openapi/v1.json para consultar o contrato. Mailpit recebe SMTP pela rede interna do Compose e exibe a caixa em http://localhost:8025. O perfil opcional frontend sobe a interface existente, que continua vinculada ao contrato Django durante a transição.

O SDK está definido em global.json. Na pasta backend-dotnet, execute dotnet restore --locked-mode, dotnet build -c Release e dotnet test -c Release. A imagem oficial mcr.microsoft.com/dotnet/sdk:10.0 também pode executar os comandos com esta pasta montada.

O Compose usa credenciais sintéticas e rotas locais. Database__ApplyMigrations aplica a sequência SQL com trava transacional. Database__SeedDemo exige ambiente Development. O volume nomeado mantém o banco C# separado dos dados do Django.

## Sessão e e-mail

- A interface deve enviar requisições ao mesmo origin por proxy do frontend e incluir `X-Odonto-Request: 1` nas escritas da API. O cookie de sessão é HttpOnly e deve ser preservado pelo proxy. Rotas da API aparecem em `/openapi/v1.json` em desenvolvimento.
- Contas sintéticas iniciais incluem `recepcao@clinica.example.test`, `recepcao@consultorio.example.test`, `admin@clinica.example.test` e `operacao@odonto.example.test`, com senha inicial de demonstração `Demo-local-only-2026!`.
- Login administrativo responde 202 com desafio. No primeiro acesso, configurar TOTP com os dados do desafio. Enviar o código em `POST /api/v1/auth/mfa/verify` para receber a sessão. Os códigos de recuperação são exibidos apenas na inscrição.
- Recuperação é solicitada em `POST /api/v1/auth/recover`. Mailpit captura o endereço e o link. A origem do link é configurada por `ODONTO_PUBLIC_ORIGIN`. A entrega real é uma configuração de produção posterior.
- Com a stack local iniciada, rodar `python backend-dotnet/tests/http_contract.py -v` da raiz para validar HTTP e Mailpit.
