# Contrato HTTP legado

Referência transitória da OD1-02. Em banco PostgreSQL dedicado ao teste, iniciar a imagem Django, aplicar migrações e executar seed_demo_data. Passar tests/contracts/seed_legacy.py para python manage.py shell no contêiner e apontar ODONTO_LEGACY_URL para o servidor local. Executar python -m unittest discover -s tests/contracts -p 'test_legacy_http.py' na raiz. A suíte dirige a API por HTTP, sem importar Django. O seed é exclusivo do ambiente sintético.

| Área | Entrada legada | Consumidor e comportamento alvo |
|---|---|---|
| Identidade | auth/login, auth/refresh, me, users, roles, permissions | LoginScreen e DashboardApp. Preservar login nominativo, contexto e revogação, adotando sessão 1.0, recuperação, convites e MFA. |
| Clínica e equipe | tenants, tenant/settings, units, unit-hours, specialties, professionals, professional-assignments, professional-schedules, schedule-blocks | ConfigPanel, CatalogoPanel e CadastrosPanel. Preservar configuração por clínica, vínculos e horários. Validar CRO/UF e estados da versão 1.0. |
| Pacientes | patients, responsible-parties, patient-notes | CadastrosPanel. Mudar a deduplicação de CPF do tenant para o dentista conforme CL-03, além de notas com concessão e responsável para menor. |
| Catálogo | insurance-providers, insurance-plans, procedures, procedure-eligibilities, price-tables, procedure-prices | CatalogoPanel. Preservar cadastro por clínica. Aplicar CL-04 a CL-06 na cotação, com modalidade explícita e tarifa persistida na consulta. |
| Agenda | availability, appointments, ações confirm, cancel, reschedule e set_status | AgendaPanel. Preservar consultas, filtros, conflito sequencial e recálculo. Corrigir concorrência, histórico, autorização das ações e remarcação conforme F06/F07 e CL-07. |
| Painel | dashboard/summary, notifications | OverviewPanel e DashboardApp. Preservar métricas e avisos com recorte do dentista e paginação onde aplicável. |
| Fora da API operacional 1.0 | clinic/public-info pública por slug, reminder-jobs e handoffs | Fluxos comerciais públicos e dados clínicos seguem fronteiras distintas. Publicação, mensageria de paciente e IA ficam nas versões seguintes. |

As coleções legadas retornam arrays de objetos com ID. O novo contrato pode usar paginação, nomes e esquemas documentados em OpenAPI. A suíte C# verifica os comportamentos preservados e as correções acordadas. O Django permanece disponível para comparação durante a transição.
