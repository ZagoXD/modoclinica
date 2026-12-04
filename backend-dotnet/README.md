# Backend ASP.NET Core do OdontoMais

A API da 1.0 usa um PostgreSQL próprio. A configuração do Django continua disponível para referência de contrato.

A partir da raiz, execute docker compose -f compose.dotnet.yml up -d --build. Abra http://localhost:8080/health/ready para checar PostgreSQL e http://localhost:8080/openapi/v1.json para consultar o contrato. Mailpit recebe SMTP pela rede interna do Compose e exibe a caixa em http://localhost:8025. O perfil opcional frontend sobe a interface existente, que continua vinculada ao contrato Django durante a transição.

O SDK está definido em global.json. Na pasta backend-dotnet, execute dotnet restore --locked-mode, dotnet build -c Release e dotnet test -c Release. A imagem oficial mcr.microsoft.com/dotnet/sdk:10.0 também pode executar os comandos com esta pasta montada.

O Compose usa credenciais sintéticas e rotas locais. Database__ApplyMigrations aplica a sequência SQL com trava transacional. Database__SeedDemo exige ambiente Development. O volume nomeado mantém o banco C# separado dos dados do Django.
