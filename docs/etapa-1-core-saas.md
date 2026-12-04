> Documento histórico da antiga stack Django. Para executar o produto atual, siga o [guia de aceite local](aceite-local-modoclinica-1.0.md).

# Etapa 1 - Core SaaS Odontologico

## Objetivo

Estruturar o software principal do SaaS odontologico com foco em operacao interna da clinica, mantendo o backend como fonte de verdade, com suporte nativo a multi-tenant, agenda transacional e preparo para as etapas futuras de MCP e integracao com WhatsApp.

Esta etapa cobre:

- painel web administrativo e operacional;
- API principal transacional;
- modelagem inicial do banco;
- autenticacao, autorizacao e isolamento por tenant;
- agenda, pacientes, profissionais, procedimentos e regras basicas;
- infraestrutura Docker para desenvolvimento e deploy inicial.

Esta etapa **nao** cobre ainda:

- MCP completo;
- automacao conversacional com IA;
- integracao oficial com WhatsApp;
- prontuario completo;
- financeiro avancado.

## Leitura do PDF e decisoes tecnicas

O PDF deixa quatro diretrizes centrais:

1. O sistema principal precisa ser a autoridade das regras de negocio.
2. O produto precisa nascer multi-tenant, com isolamento rigido.
3. Agenda e agendamento precisam ser tratados de forma transacional.
4. Automacao, IA e mensageria devem entrar por cima do core, nunca no lugar dele.

Com base nisso, a troca de backend para Python faz sentido, e a recomendacao para a etapa 1 e:

- **Backend:** Django + Django REST Framework
- **Banco:** PostgreSQL
- **Cache / filas leves:** Redis
- **Jobs assincronos:** Celery
- **Frontend:** Next.js + TypeScript
- **UI:** Tailwind CSS + shadcn/ui
- **Infra local:** Docker Compose
- **Observabilidade inicial:** Sentry + logs estruturados

## Stack recomendada

### Backend

- `Python 3.12`
- `Django`
- `Django REST Framework`
- `django-filter`
- `psycopg`
- `Celery`
- `Redis`
- `drf-spectacular` para documentacao OpenAPI
- `pytest` + `pytest-django`

### Frontend

- `Next.js` com App Router
- `TypeScript`
- `Tailwind CSS`
- `shadcn/ui`
- `TanStack Query`
- `React Hook Form`
- `Zod`

### Infraestrutura

- `Docker`
- `Docker Compose`
- `PostgreSQL 16`
- `Redis 7`
- `Nginx` apenas quando precisarmos de reverse proxy em homologacao/producao
- storage S3 compativel em fase posterior

## Escolhas arquiteturais principais

### 1. Multi-tenant por coluna

Para a primeira versao, a melhor estrategia e **single database + single schema + tenant_id em todas as tabelas de dominio**.

Motivos:

- menor complexidade operacional;
- mais rapido para sair do zero;
- facil integracao com Django;
- atende bem dezenas ou centenas de clinicas no inicio;
- simplifica relatorios internos e manutencao.

Regras obrigatorias:

- todo agregado de negocio carrega `tenant_id`;
- usuario interno pertence a um tenant;
- caches, filas, logs e auditoria tambem usam escopo por tenant;
- nenhuma query sensivel pode depender apenas de `id`;
- validacoes e permissoes sempre consideram tenant antes da acao.

### 2. Monolito modular

Para a etapa 1, a melhor decisao e um **monolito modular**.

Isso significa:

- um backend Django unico;
- apps separados por dominio;
- uma API REST central;
- regras de negocio concentradas em services/use-cases por modulo.

Evita complexidade prematura de microservicos e combina com o que o PDF pede: um core transacional forte e claro.

### 3. Agenda transacional

O modulo de agenda precisa nascer com cuidado, porque ele sera a base do MCP e do WhatsApp no futuro.

Decisoes recomendadas:

- usar status explicitos de consulta;
- bloquear conflitos de horario em transacao;
- tratar remarcacao como evento controlado, nao simples edicao solta;
- manter historico de mudancas;
- prever `buffer_before` e `buffer_after` por procedimento ou tipo de consulta.

## Estrutura macro do sistema

### Backend Django

Apps sugeridos:

- `core`
- `tenants`
- `users`
- `clinics`
- `professionals`
- `patients`
- `procedures`
- `appointments`
- `pricing`
- `notifications`
- `auditing`

### Frontend Next.js

Areas sugeridas:

- autenticacao
- selecao/contexto da clinica
- dashboard recepcao
- pacientes
- profissionais
- agenda
- procedimentos e precos
- configuracoes da clinica
- usuarios e permissoes

## Modelo de dominio inicial

### Entidades principais

- `Tenant`
- `ClinicUnit`
- `User`
- `Role`
- `Permission`
- `Professional`
- `Specialty`
- `ProfessionalSchedule`
- `ScheduleBlock`
- `Patient`
- `ResponsibleParty`
- `PatientNote`
- `ProcedureType`
- `PriceTable`
- `ProcedurePrice`
- `ProcedureEligibility`
- `Appointment`
- `AppointmentStatusHistory`
- `ReminderJob`
- `AuditLog`
- `TenantSettings`

### Regras importantes por modulo

#### Tenant e seguranca

- cada clinica e um tenant;
- cada unidade pertence a um tenant;
- cada usuario interno pertence a um tenant;
- usuarios so enxergam dados do proprio tenant;
- opcionalmente, usuarios podem ser limitados por unidade.

#### Pacientes

- duplicidade deve ser verificada dentro do tenant;
- CPF e telefone podem repetir entre tenants;
- cadastro precisa permitir responsavel e observacoes;
- historico operacional do paciente deve ser preservado.

#### Profissionais

- profissional pertence ao tenant;
- pode atuar em uma ou varias unidades;
- pode ter especialidades e procedimentos elegiveis;
- precisa suportar agenda regular e bloqueios.

#### Procedimentos e precificacao

- cada procedimento tem duracao padrao;
- preco pode variar por clinica, unidade, profissional ou tabela;
- o sistema precisa suportar convenios depois, sem quebrar a modelagem inicial;
- elegibilidade deve dizer quais profissionais executam quais procedimentos.

#### Agenda

- consulta pertence a tenant, unidade, profissional, paciente e procedimento;
- horarios disponiveis nao podem ser inferidos pelo frontend;
- criacao, cancelamento e remarcacao passam por regra central;
- toda mudanca de status gera historico.

## Fases da etapa 1

### Fase 1 - Fundacao tecnica

Objetivo: deixar o projeto pronto para desenvolver com consistencia.

Entregas:

- monorepo com `frontend/`, `backend/`, `infra/` e `docs/`;
- Docker Compose com `frontend`, `backend`, `postgres` e `redis`;
- projeto Django inicial com DRF e healthcheck;
- projeto Next.js inicial com layout base;
- padrao de variaveis de ambiente;
- autenticacao inicial;
- seeds basicos de ambiente local.

Resultado esperado:

- o projeto sobe inteiro com um comando;
- backend responde API;
- frontend autentica e consome API base;
- infraestrutura local esta padronizada.

### Fase 2 - Fundacao multi-tenant e seguranca

Objetivo: garantir isolamento correto desde o inicio.

Entregas:

- modelos `Tenant`, `ClinicUnit`, `User`, `Role`, `Permission`;
- middleware/contexto de tenant;
- escopo por tenant em repositories/querysets/servicos;
- RBAC inicial;
- trilha minima de auditoria;
- testes de isolamento entre tenants.

Resultado esperado:

- qualquer acao do sistema ja nasce tenant-scoped;
- usuarios internos tem acesso controlado por perfil.

### Fase 3 - Cadastros operacionais

Objetivo: entregar o nucleo administrativo da clinica.

Entregas:

- cadastro de unidades;
- cadastro de profissionais;
- cadastro de especialidades;
- cadastro de pacientes;
- deduplicacao interna por telefone/CPF;
- cadastro de procedimentos;
- regras de elegibilidade por profissional.

Resultado esperado:

- a recepcao consegue manter toda a base minima da clinica dentro do sistema.

### Fase 4 - Agenda e agendamento transacional

Objetivo: entregar o coracao do produto.

Entregas:

- grade de agenda por profissional;
- horarios de funcionamento;
- bloqueios e indisponibilidades;
- agendamento manual pela recepcao;
- confirmacao, cancelamento e remarcacao;
- historico de status;
- validacao de conflito com transacao e lock.

Resultado esperado:

- o sistema ja funciona como software operacional da recepcao.

### Fase 5 - Precos, convenios e camada operacional

Objetivo: preparar dados necessarios para operacao real e futura automacao.

Entregas:

- preco base por procedimento;
- tabela por unidade ou profissional;
- base para convenio;
- observacoes e instrucoes pre-consulta;
- filtros e relatorios simples de operacao.

Resultado esperado:

- a clinica tem uma operacao coerente de agenda e precificacao.

### Fase 6 - Jobs internos e eventos

Objetivo: preparar integracoes futuras sem misturar responsabilidades cedo demais.

Entregas:

- Celery + Redis configurados;
- eventos de dominio para agendamento e alteracoes;
- jobs de lembrete interno;
- auditoria de acoes criticas;
- webhooks internos prontos para uso posterior.

Resultado esperado:

- o core SaaS fica pronto para servir MCP e WhatsApp na etapa 2 e 3.

## Ordem recomendada de implementacao

1. Infra local com Docker Compose.
2. Backend Django com DRF e autenticacao.
3. Modelos base de tenant, usuario, unidade e RBAC.
4. Cadastros de pacientes, profissionais e procedimentos.
5. Modulo de agenda com regras transacionais.
6. Painel web da recepcao.
7. Jobs, auditoria e eventos internos.

## Estrutura sugerida do repositorio

```text
odonto/
  backend/
    config/
    apps/
      core/
      tenants/
      users/
      clinics/
      professionals/
      patients/
      procedures/
      appointments/
      pricing/
      notifications/
      auditing/
    tests/
    manage.py
  frontend/
    src/
      app/
      components/
      features/
      lib/
    public/
  infra/
    docker/
    scripts/
  docs/
    etapa-1-core-saas.md
  .env.example
  docker-compose.yml
  README.md
```

## API inicial sugerida

Rotas prioritarias para a etapa 1:

- `POST /auth/login`
- `GET /me`
- `GET /patients`
- `POST /patients`
- `GET /professionals`
- `POST /professionals`
- `GET /procedures`
- `POST /procedures`
- `GET /appointments`
- `POST /appointments`
- `POST /appointments/{id}/confirm`
- `POST /appointments/{id}/cancel`
- `POST /appointments/{id}/reschedule`
- `GET /availability`
- `GET /clinic/public-info`

## Regras de agenda que precisam existir desde a primeira versao

- nao permitir dois agendamentos conflitantes para o mesmo profissional;
- respeitar horario de funcionamento da unidade;
- respeitar bloqueios manuais do profissional;
- respeitar duracao do procedimento;
- respeitar buffers configurados;
- toda remarcacao gera historico;
- toda cancelamento registra motivo e origem quando possivel.

## Docker da etapa 1

Servicos minimos:

- `frontend`
- `backend`
- `postgres`
- `redis`

Servicos opcionais logo depois:

- `worker`
- `beat`
- `mailhog`

## O que eu recomendo como stack final da etapa 1

Se a decisao e sair de Node e ir para Python, eu seguiria assim:

- **Frontend:** Next.js + TypeScript + Tailwind + shadcn/ui
- **Backend:** Django + DRF + Celery
- **Banco:** PostgreSQL
- **Cache/filas:** Redis
- **Infra:** Docker Compose no desenvolvimento e containers no deploy
- **Auth:** sessao ou JWT com refresh; para backoffice eu tenderia a usar JWT curto + refresh seguro
- **Docs de API:** OpenAPI gerado pelo backend
- **Testes:** pytest no backend e Playwright depois no frontend

## Riscos que valem atencao desde o inicio

- tentar acoplar WhatsApp e IA antes da agenda estar madura;
- deixar tenant como detalhe e nao como regra estrutural;
- modelar agenda sem historico de estados;
- criar frontend demais antes de estabilizar contratos da API;
- deixar precificacao e procedimento confusos, o que depois quebra agendamento e automacao.

## Proximo passo recomendado

Depois desta estruturacao, o melhor passo e iniciar a **Fase 1 - Fundacao tecnica**, criando:

1. `docker-compose.yml`
2. `backend/` com Django + DRF
3. `frontend/` com Next.js
4. `.env.example`
5. `README.md` com instrucoes para subir o ambiente

Esse seria o ponto de partida ideal para comecarmos a implementar a etapa 1 de forma organizada.
