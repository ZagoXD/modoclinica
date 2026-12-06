# Modo Clínica

SaaS odontológico para cadastro, preços, agenda e operação de clínicas. A stack local reúne o site e o painel Next.js, a API ASP.NET Core, PostgreSQL e Mailpit.

O código está em [ZagoXD/modoclinica](https://github.com/ZagoXD/modoclinica). O nome público do produto é **Modo Clínica** e o domínio escolhido é `modoclinica.com.br`.

## Backend 1.0 local

Com Docker iniciado, rode na raiz:

```bash
docker compose up -d --build
```

- Site e painel em [localhost:3000](http://localhost:3000)
- Prontidão da API em [localhost:8080/health/ready](http://localhost:8080/health/ready)
- Contrato em [localhost:8080/openapi/v1.json](http://localhost:8080/openapi/v1.json)
- Convites e links de recuperação no [Mailpit](http://localhost:8025)

A recepção de demonstração usa `recepcao@clinica.example.test` e `Demo-local-only-2026!`. As demais contas e as instruções de integração estão no [guia do backend](backend-dotnet/README.md). O Compose inicializa uma base sintética própria para a 1.0.

O [guia de aceite local](docs/1.0/aceite-local-modoclinica-1.0.md) mostra como executar a regressão com dados sintéticos e reúne as pendências de hospedagem. O [backlog da 1.0](docs/1.0/backlog-modoclinica-1.0.md) rastreia os critérios por tarefa.

O [plano de qualidade](docs/plano-testes-modoclinica.md) descreve a cobertura esperada e as evidências de teste exigidas em cada PR.

O [índice da documentação](docs/README.md) reúne o histórico da 1.0 e o [planejamento da 2.0](docs/2.0/README.md).
