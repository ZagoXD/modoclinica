# Odonto SaaS

SaaS odontologico multi-tenant com foco na operacao da recepcao, agenda transacional, cadastros completos e base pronta para as proximas etapas de MCP e integracao com WhatsApp.

## O que esta pronto na etapa 1

- backend em `Django + DRF + PostgreSQL + Redis + Celery`;
- frontend em `Next.js + TypeScript + Tailwind`;
- autenticacao JWT;
- multi-tenant por `tenant_id`;
- usuarios internos com papeis;
- unidades e horarios de funcionamento;
- profissionais, especialidades, vinculo por unidade e agenda semanal;
- pacientes, responsaveis e notas;
- procedimentos, elegibilidade, convenio, tabela de preco e preco por procedimento;
- agenda com disponibilidade real, confirmacao, cancelamento, remarcacao, falta e conclusao;
- auditoria basica;
- seed demo para teste manual;
- dockerizacao completa da aplicacao.

## Estrutura

```text
backend/   API principal e regras de negocio
frontend/  Painel operacional
docs/      Planejamento e arquitetura
```

## Como subir com Docker

1. Crie o arquivo `.env` a partir de `.env.example`.
2. Rode:

```bash
docker compose up --build
```

3. Acesse:

- frontend: [http://localhost:3000](http://localhost:3000)
- backend: [http://localhost:8000/api/docs/](http://localhost:8000/api/docs/)
- healthcheck: [http://localhost:8000/health/](http://localhost:8000/health/)

## Credenciais demo

- admin: `admin@sorrisoprime.com` / `Admin123!`
- recepcao: `recepcao@sorrisoprime.com` / `Recepcao123!`

## Execucao local sem Docker

### Backend

```bash
cd backend
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo_data
python manage.py runserver
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Testes executados

### Backend

```bash
cd backend
python -m pytest
python manage.py check
```

### Frontend

```bash
cd frontend
npm run lint
npm run build
```

## Observacoes

- o backend usa SQLite por fallback fora do Docker e PostgreSQL dentro do Docker;
- o `worker` Celery ja sobe no Compose para preparar a base de jobs;
- a seed demo popula tenant, usuarios, unidade, profissionais, pacientes, procedimentos, convenio, tabela de preco e um agendamento inicial.

## Proximos passos

Depois de validar manualmente a etapa 1, o projeto fica pronto para:

1. expor o MCP multi-tenant sobre esse core;
2. ligar automacao e workflows;
3. integrar WhatsApp e agente de IA com segurança.
