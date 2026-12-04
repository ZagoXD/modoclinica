# Modo Clínica

SaaS odontológico para cadastro, preços, agenda e operação de clínicas. O backend 1.0 usa ASP.NET Core e PostgreSQL. O painel existente usa Next.js e ainda acessa a API Django legada.

O código está em [ZagoXD/modoclinica](https://github.com/ZagoXD/modoclinica). O nome público do produto é **Modo Clínica** e o domínio escolhido é `modoclinica.com.br`.

## Backend 1.0 local

Com Docker iniciado, rode na raiz:

```bash
docker compose up -d --build
python backend-dotnet/tests/http_contract.py -v
```

- Prontidão da API em [localhost:8080/health/ready](http://localhost:8080/health/ready)
- Contrato em [localhost:8080/openapi/v1.json](http://localhost:8080/openapi/v1.json)
- Convites e links de recuperação no [Mailpit](http://localhost:8025)

A recepção de demonstração usa `recepcao@clinica.example.test` e `Demo-local-only-2026!`. As demais contas e as instruções de integração estão no [guia do backend](backend-dotnet/README.md). O Compose inicializa uma base sintética própria para a 1.0.

## Painel legado

Para trabalhar no painel atual, copie `.env.example` para `.env` se o arquivo ainda não existir e rode:

```bash
docker compose -f compose.legacy.yml up -d --build
```

O painel fica em [localhost:3000](http://localhost:3000) e a referência Django em [localhost:8000/api/docs](http://localhost:8000/api/docs/). As contas dessa base usam `admin@sorrisoprime.com` com `Admin123!` e `recepcao@sorrisoprime.com` com `Recepcao123!`. Os dados locais do Django ficam num volume separado.

O [backlog da 1.0](docs/backlog-modoclinica-1.0.md) acompanha o aceite e as pendências de integração.
