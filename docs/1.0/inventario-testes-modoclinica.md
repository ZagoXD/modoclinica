# Inventário de testes da Modo Clínica 1.0

Este inventário fixa o escopo da API do piloto a partir do OpenAPI do commit `3c6b54d`. Cada ID é o ponto de partida de uma família de casos. Acrescente um sufixo para cada comportamento independente e registre papel, escopo, entrada e efeito no teste ou na matriz da tarefa correspondente. A camada inicial da tabela é contrato HTTP em PostgreSQL. A matriz de permissões acrescenta verificações em QT-04 para cada operação privada.

## Operações HTTP

| ID | Operação pública no contrato | Tarefa | Backlog | Fluxo de referência |
|---|---|---|---|---|
| CT-01 | `GET /api/v1/version` | QT-12 | OD1-03, OD1-25 | F01–F10 |
| ID-01 | `POST /api/v1/auth/mfa/verify` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| CM-01 | `GET /api/v1/plans` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| CM-02 | `GET /api/v1/clinic/subscription` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| CM-03 | `PUT /api/v1/operations/clinics/{clinicId}/subscription` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| CM-04 | `POST /api/v1/interests` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| CM-05 | `GET /api/v1/operations/interests` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| CM-06 | `GET /api/v1/operations/clinics` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| CM-07 | `POST /api/v1/operations/clinics` | QT-05 | OD1-09, OD1-10, OD1-12 | F01, F02, F08 / W01, W07 |
| ID-02 | `GET /api/v1/clinic/users` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-03 | `POST /api/v1/clinic/users/invite` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-04 | `POST /api/v1/clinic/users/{id}/reissue` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-05 | `PUT /api/v1/clinic/users/{id}/active` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-06 | `PUT /api/v1/clinic/users/{id}/notes-access` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| EQ-01 | `GET /api/v1/clinic/settings` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-02 | `PUT /api/v1/clinic/settings` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-03 | `GET /api/v1/units` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-04 | `POST /api/v1/units` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-05 | `PUT /api/v1/units/{id}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-06 | `GET /api/v1/units/{id}/hours` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-07 | `PUT /api/v1/units/{id}/hours/{weekday}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-08 | `PUT /api/v1/units/{id}/exceptions/{day}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-09 | `DELETE /api/v1/units/{id}/exceptions/{day}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-10 | `GET /api/v1/specialties` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-11 | `POST /api/v1/specialties` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-12 | `PUT /api/v1/specialties/{id}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-13 | `GET /api/v1/dentists` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-14 | `POST /api/v1/dentists` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-15 | `GET /api/v1/dentists/{id}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-16 | `PUT /api/v1/dentists/{id}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-17 | `PUT /api/v1/dentists/{id}/units/{unitId}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-18 | `PUT /api/v1/dentists/{id}/units/{unitId}/hours/{weekday}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-19 | `POST /api/v1/dentists/{id}/invite` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-20 | `PUT /api/v1/dentists/{id}/units/{unitId}/hours` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-21 | `DELETE /api/v1/dentists/{id}/units/{unitId}/hours/{weekday}` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-22 | `PUT /api/v1/units/{id}/hours` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| EQ-23 | `GET /api/v1/units/{id}/dentists` | QT-06 | OD1-13, OD1-14 | F03, F04 / W06, W07 / CL-01 |
| PC-01 | `GET /api/v1/insurers` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-02 | `POST /api/v1/insurers` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-03 | `GET /api/v1/insurance-plans` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-04 | `POST /api/v1/insurance-plans` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-05 | `GET /api/v1/procedures` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-06 | `POST /api/v1/procedures` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-07 | `PUT /api/v1/insurers/{id}` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-08 | `PUT /api/v1/insurance-plans/{id}` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-09 | `PUT /api/v1/procedures/{id}` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PA-01 | `GET /api/v1/patients` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-02 | `POST /api/v1/patients` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-03 | `POST /api/v1/patients/search` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-04 | `GET /api/v1/patients/{id}` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-05 | `PUT /api/v1/patients/{id}` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-06 | `GET /api/v1/patients/{id}/responsibles` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-07 | `POST /api/v1/patients/{id}/responsibles` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-08 | `PUT /api/v1/patients/{id}/responsibles/{responsibleId}` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-09 | `GET /api/v1/patients/{id}/notes` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PA-10 | `POST /api/v1/patients/{id}/notes` | QT-07 | OD1-16 | F05 / W05 / CL-02–04 |
| PC-10 | `GET /api/v1/price-tables` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-11 | `POST /api/v1/price-tables` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-12 | `GET /api/v1/price-tables/{id}/lines` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-13 | `PUT /api/v1/price-tables/{id}` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-14 | `PUT /api/v1/price-tables/{id}/lines/{procedureId}` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| PC-15 | `POST /api/v1/quotes` | QT-08 | OD1-15, OD1-17 | F03, F06 / W06 / CL-04–07 |
| AG-01 | `POST /api/v1/availability` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AG-02 | `GET /api/v1/schedule-blocks` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AG-03 | `POST /api/v1/schedule-blocks` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AG-04 | `DELETE /api/v1/schedule-blocks/{id}` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AG-05 | `GET /api/v1/appointments` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AG-06 | `POST /api/v1/appointments` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AG-07 | `GET /api/v1/appointments/{id}` | QT-09 | OD1-18, OD1-19 | F06 / W04 / CL-07 |
| AT-06 | `PUT /api/v1/appointments/{id}` | QT-10 | OD1-20 | F07 / W04 / CL-07 |
| AT-01 | `GET /api/v1/appointments/{id}/history` | QT-10 | OD1-20, OD1-21 | F03, F07 / W03, W04 / CL-07 |
| AT-02 | `POST /api/v1/appointments/{id}/status` | QT-10 | OD1-20, OD1-21 | F03, F07 / W03, W04 / CL-07 |
| AT-03 | `GET /api/v1/dashboard/summary` | QT-10 | OD1-20, OD1-21 | F03, F07 / W03, W04 / CL-07 |
| AT-04 | `GET /api/v1/notifications` | QT-10 | OD1-20, OD1-21 | F03, F07 / W03, W04 / CL-07 |
| AT-05 | `PUT /api/v1/notifications/{id}/read` | QT-10 | OD1-20, OD1-21 | F03, F07 / W03, W04 / CL-07 |
| GV-01 | `GET /api/v1/clinic/audit` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-02 | `GET /api/v1/privacy/requests` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-03 | `POST /api/v1/privacy/requests` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-04 | `POST /api/v1/privacy/requests/{id}/verify` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-05 | `POST /api/v1/privacy/requests/{id}/resolve` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-06 | `POST /api/v1/privacy/requests/{id}/export` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-07 | `POST /api/v1/privacy/requests/{id}/download` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-08 | `GET /api/v1/clinic/support-grants` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-09 | `POST /api/v1/clinic/support-grants` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-10 | `POST /api/v1/clinic/support-grants/{id}/revoke` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| GV-11 | `GET /api/v1/operations/support/{clinicId}/diagnostics` | QT-11 | OD1-22, OD1-24 | F09 / W07 |
| ID-07 | `POST /api/v1/auth/login` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-08 | `POST /api/v1/auth/refresh` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-09 | `POST /api/v1/auth/logout` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-10 | `GET /api/v1/auth/me` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-11 | `POST /api/v1/auth/recover` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-12 | `POST /api/v1/auth/reset` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-13 | `POST /api/v1/auth/accept-invite` | QT-03 | OD1-06–10 | F02, F04, F10 / W02 |
| ID-14 | `POST /api/v1/auth/change-password` | QT-03 | OD1-06–10 | F02 / W02 |

## Jornadas e verificação fora do contrato HTTP

| ID | Escopo | Tarefa e camada | Evidência na base |
|---|---|---|---|
| UI-01 | W01 site, planos, interesse e avisos públicos | QT-05, QT-13 / Playwright | Site, interesse e navegação |
| UI-02 | W02 login, convite, recuperação e retorno ao painel | QT-03, QT-13 / Playwright | Convite, recuperação, revogação e link expirado |
| UI-03 | W03 painel, checklist, alertas e onboarding | QT-10, QT-13 / Playwright | Ativação e entrada no painel |
| UI-04 | W04 agenda, preço, criação e detalhe | QT-09, QT-13 / Playwright | Agendamento, histórico e duas agendas restritas |
| UI-05 | W05 busca, perfil, notas e responsáveis | QT-07, QT-13 / Playwright | Cadastro e listas de dentistas |
| UI-06 | W06 equipe, catálogo e unidades | QT-06, QT-08, QT-13 / Playwright | Configuração de unidade, dentista e procedimento |
| UI-07 | W07 configuração, privacidade e operação | QT-11, QT-13 / Playwright | Provisionamento, exportação, suspensão |
| CP-01 | Estados de carregamento, erro e lista vazia | FE-05 / Storybook | Anúncio por `status` e `alert`, mensagem padrão e própria |
| CP-02 | Seções nomeadas e moldura pública | FE-05 / Storybook | Região pelo título, navegação, rodapé e título longo sem rolagem |
| CP-03 | Formulário de ação | FE-05 / Storybook | Rótulo de cada tipo de campo, envio, limpeza, erro, bloqueio durante o envio |
| CP-04 | Editor de cadastro e consulta à API | FE-05 / Storybook com MSW | Lista, vazio, falha, criação com POST, edição com PUT, detalhe próprio e troca de consulta |
| CP-05 | Proxy de páginas | FE-05 / Vitest | CSP com nonce por requisição, `no-store`, eval só em desenvolvimento e rotas fora do proxy |
| CP-06 | Regras puras de formulário | FE-05 / Vitest | Campos, leitura do `FormData`, expediente, contato e rótulos |
| CP-07 | Botões | FE-06 / Storybook | Variantes e tamanhos, Enter e Espaço, envio bloqueado com progresso, desabilitado fora do foco, texto longo |
| CP-08 | Controles de formulário | FE-06 / Storybook | Rótulo e valor, setas no grupo de opções, inválido, desabilitado, rótulo longo sem alargar |
| CP-09 | Selo de estado | FE-06 / Storybook | Ponto decorativo e palavra para cada estado da API, estado desconhecido, texto longo |
| CP-10 | Campo com ajuda e erro | FE-06 / Storybook | Rótulo ligado, descrição por `aria-describedby`, `aria-invalid`, obrigatório e opcional |
| CP-11 | Alertas e esqueleto | FE-06 / Storybook | Erro como `alert`, demais tons como `status`, conteúdo estático, carregamento anunciado uma vez |
| CP-12 | Vazio e abas | FE-06 / Storybook | Próxima ação no vazio, setas, Home e End, aba desabilitada pulada, abas controladas |
| CP-13 | Seções e cabeçalho da página | FE-06 / Storybook | Região nomeada pelo título, h1 da página, descrição e ações opcionais |
| CP-14 | Tabela de dados | FE-06 / Storybook | Legenda, cabeçalho fixo, região rolável focável, carregamento, erro, vazio, largura estreita |
| CP-15 | Diálogo | FE-06 / Storybook | Foco preso e devolvido, Esc, Fechar, pedido de fechamento do sistema, fechamento por formulário |
| CP-16 | Layouts de página e formulário | FE-06 / Storybook | Coluna complementar nomeada, formulário nomeado, bloqueio e retorno |
| CP-17 | Matriz de temas e larguras | FE-06 / Storybook | Todos os componentes nos temas claro e escuro, em 360, 768 e 1440 px, com axe e sem rolagem horizontal |
| OP-01 | Readiness, liveness, migrations 0001–0015 e reexecução | QT-14 / PostgreSQL | Readiness usada na CI |
| OP-02 | Restrições de FK, tenant, unicidade de CPF e tarifa, exclusão de agenda | QT-04, QT-07, QT-08, QT-09, QT-14 / PostgreSQL | Cobertura parcial nos fluxos integrados |
| OP-03 | Fila de e-mail, reentrega, atraso e mensagens | QT-03, QT-11 / PostgreSQL e Mailpit | Entrega na recuperação de acesso |
| OP-04 | Restauração local, volume de chaves, latência e logs | QT-14 / Compose e PostgreSQL | [Aceite local](aceite-local-modoclinica-1.0.md) |
| OP-05 | Seleção por escopo e gate obrigatório | QT-15, QT-16, FE-05 / CI | Seis testes do seletor de CI e três da cobertura das linhas alteradas do frontend |

Para cada operação, registrar sucesso, rejeições de autenticação e papel, recursos fora do escopo, limites relevantes e efeito durável esperado. Para mutações compartilhadas, cobrir repetição e disputa. Para jornadas, registrar carregamento, erro recuperável, sucesso e navegação por teclado e viewport quando aplicáveis. Os casos `CP-` verificam componentes e o código do cliente isoladamente, e uma violação de acessibilidade apontada pelo axe falha o caso.

Os testes HTTP de autorização usam os IDs da tabela com os sufixos `requires_session`, `requires_write_header` e `rejects_reception` ou `rejects_dentist` para ações administrativas e da plataforma. Execute `python backend-dotnet/tests/run_stack.py http -v contract_access` para verificar esses casos. As consultas de pacientes e agenda com filtros de outra clínica verificam o mesmo 404 usado pelos detalhes.

| Casos | Evidência automatizada | Comando na raiz |
|---|---|---|
| CL-01, EQ-04, EQ-16 | Capacidade de unidades, estado de rascunho e ativação do dentista após vínculo | `python backend-dotnet/tests/run_stack.py http -v contract_clinic` |
| CL-02, CL-03, PA-02, PA-09 | Ativação, entrada inválida, corrida de CPF por dentista e concessão de notas na sessão existente | `python backend-dotnet/tests/run_stack.py http -v contract_clinic` |
| CL-07, PC-06, AG-01 | Limites de preço e duração, recotação, permanência do valor na reserva e fechamento excepcional | `python backend-dotnet/tests/run_stack.py http -v contract_clinic` |
| GV-07, GV-11 | Expiração de exportação, mínimo de dados no suporte e revogação | `python backend-dotnet/tests/run_stack.py http -v contract_clinic` |
| EQ-20–EQ-23, AG-01 | Semana da unidade e do dentista, pausas, limite ao funcionamento da unidade, remoção de um dia e motivo do dia sem horário | `python backend-dotnet/tests/run_stack.py http -v contract_week` |
| OP-01 | Inventário de migrações, atualização de um banco anterior, rollback e reexecução | `python backend-dotnet/tests/run_stack.py http -v contract_operation` |
| CM-03, CM-04, CM-07, CL-04 | Fronteiras da carência, rollback do provisionamento, interesse protegido e histórico do convênio preservado | `python backend-dotnet/tests/run_stack.py http -v contract_pilot` |
| CP-01–CP-17, OP-05 | Componentes no Chromium com axe, regras do cliente e gate de 95% do frontend, total e nas linhas alteradas | `npm --prefix frontend run test:coverage` |
| CT-01 | Tipos, propriedades obrigatórias, formatos e nulabilidade dos esquemas da API usados nos fluxos críticos | `python backend-dotnet/tests/run_stack.py http -v SessionContract.test_CT_01_critical_openapi_schemas_preserve_client_contract` |

## Medição inicial

A base reproduzível é o commit de implantação local [`771277e`](https://github.com/ZagoXD/modoclinica/commit/771277e60ea7a11eb8d877cc079df021280b91d6). A [execução de referência](https://github.com/ZagoXD/modoclinica/actions/runs/47320887084) cobre 15 casos xUnit, oito casos HTTP, cinco jornadas de navegador e seis casos do seletor. Cada caso HTTP pode conter várias asserções. Os resultados desta base registram contagem, sucesso e duração por suíte. A medição de linhas e ramificações e o histórico de flakiness ainda precisam de instrumentação.

O caso de publicação do OpenAPI compara as operações reais de desenvolvimento com a tabela deste documento. Adições e remoções exigem atualizar a tabela e associar a regra aos casos da tarefa correspondente. Encontre os comandos e a sequência no [plano de qualidade](../plano-testes-modoclinica.md).

A fundação OD1-01–05 entra nos casos de CI, contrato, isolamento e operação. As tarefas OD1-24 e OD1-25 também dependem do aceite e da evidência do ambiente, conforme o [backlog](backlog-modoclinica-1.0.md).
