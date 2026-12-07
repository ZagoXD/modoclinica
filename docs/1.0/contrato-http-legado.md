# Contrato HTTP legado

Registro histórico da OD1-02. O runtime Django e seus testes podem ser consultados no [commit de referência](https://github.com/ZagoXD/modoclinica/tree/bf65abce7f8e8a23e34e30852df2056feb2af6be). O painel atual usa a API C#.

| Área | Entrada legada | Consumidor e comportamento alvo |
|---|---|---|
| Identidade | auth/login, auth/refresh, me, users, roles, permissions | LoginScreen e DashboardApp. Preservar login nominativo, contexto e revogação, adotando sessão 1.0, recuperação, convites e MFA. |
| Clínica e equipe | tenants, tenant/settings, units, unit-hours, specialties, professionals, professional-assignments, professional-schedules, schedule-blocks | ConfigPanel, CatalogoPanel e CadastrosPanel. Preservar configuração por clínica, vínculos e horários. Validar CRO/UF e estados da versão 1.0. |
| Pacientes | patients, responsible-parties, patient-notes | CadastrosPanel. Mudar a deduplicação de CPF do tenant para o dentista conforme CL-03, além de notas com concessão e responsável para menor. |
| Catálogo | insurance-providers, insurance-plans, procedures, procedure-eligibilities, price-tables, procedure-prices | CatalogoPanel. Preservar cadastro por clínica. Aplicar CL-04 a CL-06 na cotação, com modalidade explícita e tarifa persistida na consulta. |
| Agenda | availability, appointments, ações confirm, cancel, reschedule e set_status | AgendaPanel. Preservar consultas, filtros, conflito sequencial e recálculo. Corrigir concorrência, histórico, autorização das ações e remarcação conforme F06/F07 e CL-07. |
| Painel | dashboard/summary, notifications | OverviewPanel e DashboardApp. Preservar métricas e avisos com recorte do dentista e paginação onde aplicável. |
| Fora da API operacional 1.0 | clinic/public-info pública por slug, reminder-jobs e handoffs | Fluxos comerciais públicos e dados clínicos seguem fronteiras distintas. Publicação, mensageria de paciente e IA ficam nas versões seguintes. |
