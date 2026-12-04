# Backend ASP.NET Core da Modo Clínica

A API da 1.0 usa um PostgreSQL próprio. A configuração do Django continua disponível para referência de contrato.

A partir da raiz, execute `docker compose up -d --build`. Abra http://localhost:8080/health/ready para checar PostgreSQL e http://localhost:8080/openapi/v1.json para consultar o contrato. Mailpit recebe SMTP pela rede interna do Compose e exibe a caixa em http://localhost:8025. Use `docker compose -f compose.legacy.yml up -d --build` para executar o painel antigo com Django.

O SDK está definido em global.json. Na pasta backend-dotnet, execute dotnet restore --locked-mode, dotnet build -c Release e dotnet test -c Release. A imagem oficial mcr.microsoft.com/dotnet/sdk:10.0 também pode executar os comandos com esta pasta montada.

O Compose usa credenciais sintéticas e rotas locais. Database__ApplyMigrations aplica a sequência SQL com trava transacional. Database__SeedDemo exige ambiente Development. O volume nomeado mantém o banco C# separado dos dados do Django.

## Sessão e e-mail

- A interface deve enviar requisições ao mesmo origin por proxy do frontend e incluir `X-Odonto-Request: 1` nas escritas da API. O cookie de sessão é HttpOnly e deve ser preservado pelo proxy. Rotas da API aparecem em `/openapi/v1.json` em desenvolvimento.
- Contas sintéticas iniciais incluem `recepcao@clinica.example.test`, `recepcao@consultorio.example.test`, `admin@clinica.example.test` e `operacao@odonto.example.test`, com senha inicial de demonstração `Demo-local-only-2026!`.
- Login administrativo responde 202 com desafio. No primeiro acesso, configurar TOTP com os dados do desafio. Enviar o código em `POST /api/v1/auth/mfa/verify` para receber a sessão. Os códigos de recuperação são exibidos apenas na inscrição.
- Recuperação é solicitada em `POST /api/v1/auth/recover`. Mailpit captura o endereço e o link. A origem do link é configurada por `ODONTO_PUBLIC_ORIGIN`. A entrega real é uma configuração de produção posterior.
- Com a stack local iniciada, rodar `python backend-dotnet/tests/http_contract.py -v` da raiz para validar HTTP e Mailpit.

## Integração com o painel 1.0

As rotas abaixo usam o prefixo `/api/v1`, identificadores UUID e campos JSON em camelCase. Respostas de erro usam Problem Details com `status`, `title` e, quando aplicável, `code`. A clínica vem da sessão.

| Tela ou fluxo | Rotas iniciais |
| --- | --- |
| Site comercial | `GET /plans` e `POST /interests`. A cobrança do piloto é simulada. |
| Login, convite e recuperação | `POST /auth/login`, `GET /auth/me`, `POST /auth/mfa/verify`, `POST /auth/accept-invite`, `POST /auth/recover`, `POST /auth/reset`. As páginas do link usam `/aceitar-convite` e `/redefinir-senha` com `token` na query. |
| Visão geral e avisos | `GET /dashboard/summary`, `GET /notifications`, `PUT /notifications/{id}/read`, `GET /clinic/subscription`. |
| Configurações e cadastros | `/clinic/settings`, `/units`, `/dentists`, `/specialties`, `/insurers`, `/insurance-plans`, `/procedures`, `/price-tables`, `/patients`. |
| Agenda | `POST /quotes`, `POST /availability`, `GET /appointments?from=…&until=…`, `POST /appointments`, `PUT /appointments/{id}`, `POST /appointments/{id}/status`, `GET /appointments/{id}/history`. Datas da API usam ISO 8601. Em conflito, a resposta pode incluir horários alternativos. |
| Privacidade e administração | `/clinic/users`, `/clinic/audit`, `/clinic/support-grants`, `/privacy/requests`, `/operations/interests`. |

O [contrato legado](../docs/contrato-http-legado.md) descreve a correspondência de domínios durante a integração. Os fluxos e permissões estão na [especificação 1.0](../docs/especificacao-modoclinica-1.0.md).

Verificação temporária da seleção de CI.
