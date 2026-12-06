# Evidências de qualidade da Modo Clínica 1.0

O [inventário](inventario-testes-modoclinica.md) registra 89 operações HTTP e associa as famílias de testes a requisitos, fluxos e regras de permissão. O [plano de qualidade](../plano-testes-modoclinica.md) contém os comandos locais e a política de revisão. Os números da suíte contam execuções independentes, incluindo cada combinação parametrizada com resultado próprio.

## Resultados medidos

| Suíte | Base da 1.0 local | Após a expansão |
|---|---:|---:|
| xUnit em C# | 15 | 92 |
| Contratos HTTP em PostgreSQL | 8 | 460 |
| Jornadas Playwright em Chromium | 5 | 23 |
| Testes unitários do cliente Next.js | 0 | 33 |
| Testes do seletor e dos gates de CI | 6 | 14 |
| **Total** | **34** | **622** |

A cobertura combinada na API foi de **96,2% das linhas executáveis** (2.632 de 2.737) e **81,2% das ramificações** (926 de 1.141), excluindo fontes geradas em `obj/`. A primeira medição combinada foi de 91,2% das linhas e 73,4% das ramificações. Os pisos dos módulos preservam a cobertura acumulada. Para mudanças novas, o gate exige 85% das linhas e 80% das ramificações executáveis do diff, com 90% nas áreas críticas. [Base local](https://github.com/ZagoXD/modoclinica/actions/runs/47320887084) [Medição final](https://github.com/ZagoXD/modoclinica/actions/runs/47379604601/job/145204874873)

O ensaio estendido detectou **6 de 6 mutações dirigidas**. Com até 30 operações concorrentes, o p95 foi de 333,2 ms para 150 leituras e 305,7 ms para 30 gravações. A restauração levou 5,37 s e reconciliou 12 clínicas, 50.002 pacientes e 50.032 consultas. Durante a interrupção do banco, a prontidão devolveu 503, a liveness permaneceu disponível e os logs omitiram o marcador sensível. [Execução estendida](https://github.com/ZagoXD/modoclinica/actions/runs/47379604799)

As três execuções consecutivas na versão consolidada passaram em stacks novas. Cada uma executou 92 casos xUnit, 460 contratos HTTP, 33 testes unitários do cliente e 23 jornadas Chromium. Os testes do seletor e dos gates também passaram na mesma execução. [Repetições de aceite](https://github.com/ZagoXD/modoclinica/actions/runs/47379604799/job/145203819144)

## Cobertura ampliada

Os testes adicionais elevaram a cobertura combinada para **99,2% das linhas executáveis (2.718 de 2.739)** e **98,2% das ramificações (1.121 de 1.141)** com a mesma instrumentação. O CI exige **99% de linhas e 98% de ramificações** no total, além dos pisos por módulo e do gate de mudanças. [Medição no CI](https://github.com/ZagoXD/modoclinica/actions/runs/47388337182/job/145235780599) · [Tarefa de expansão](https://github.com/ZagoXD/modoclinica/issues/71)

| Suíte | Casos executados após a expansão |
|---|---:|
| xUnit em C# | 107 |
| Contratos HTTP em PostgreSQL | 500 |
| Jornadas Playwright em Chromium | 23 |
| Testes unitários do cliente Next.js | 33 |
| Testes do seletor e dos gates de CI | 16 |
| **Total** | **679** |

As novas verificações exercitam recotação e restauração de consultas, limites de agenda, cadastros e convênios, preservação do responsável legal, permissões e ciclo de identidade. Editar a origem da consulta mantinha a mudança no cadastro e deixava o histórico sem a origem anterior e a nova. O teste AT-06 reproduziu essa falta e passou depois da correção. [Antes da correção](https://github.com/ZagoXD/modoclinica/actions/runs/47388166310/job/145234111357) · [Depois da correção](https://github.com/ZagoXD/modoclinica/actions/runs/47388337182/job/145234695673)

## Rastreabilidade da entrega

| Questão | Evidência automatizada | PRs |
|---|---|---|
| [QT-01](https://github.com/ZagoXD/modoclinica/issues/32) | Inventário de operações OpenAPI, regras, jornadas e responsabilidades. A suíte compara métodos, rotas e contratos tipados publicados. | [#57](https://github.com/ZagoXD/modoclinica/pull/57), [#60](https://github.com/ZagoXD/modoclinica/pull/60), [#67](https://github.com/ZagoXD/modoclinica/pull/67) |
| [QT-02](https://github.com/ZagoXD/modoclinica/issues/34) | Suítes executáveis separadamente com projetos Compose, banco e caixa de e-mail descartáveis, dados sintéticos e esperas condicionais. O ensaio estendido alterna a ordem do contrato HTTP. | [#57](https://github.com/ZagoXD/modoclinica/pull/57), [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#63](https://github.com/ZagoXD/modoclinica/pull/63) |
| [QT-03](https://github.com/ZagoXD/modoclinica/issues/35) | Sessão, cookies, rotação, logout, TOTP, replay, links concorrentes, validade, reemissão e preservação do MFA após troca de senha. | [#58](https://github.com/ZagoXD/modoclinica/pull/58), [#60](https://github.com/ZagoXD/modoclinica/pull/60), [#65](https://github.com/ZagoXD/modoclinica/pull/65), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-04](https://github.com/ZagoXD/modoclinica/issues/33) | Proteção por sessão e cabeçalho por rota, perfis de dentista e recepção, isolamento entre clínicas e dentistas, concessão e revogação de notas e suporte. | [#58](https://github.com/ZagoXD/modoclinica/pull/58), [#60](https://github.com/ZagoXD/modoclinica/pull/60), [#61](https://github.com/ZagoXD/modoclinica/pull/61), [#63](https://github.com/ZagoXD/modoclinica/pull/63), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-05](https://github.com/ZagoXD/modoclinica/issues/36) | Fluxo comercial local, limites, dias de carência, suspensão, eventos repetidos e fora de ordem, acesso a interesse e rollback de provisionamento. | [#58](https://github.com/ZagoXD/modoclinica/pull/58), [#67](https://github.com/ZagoXD/modoclinica/pull/67), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-06](https://github.com/ZagoXD/modoclinica/issues/39) | Configuração da clínica, fuso, capacidade de unidades, expediente, exceções, relação com unidade e ativação de dentista, concorrência do CRO e atualização de especialidades. | [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#61](https://github.com/ZagoXD/modoclinica/pull/61), [#63](https://github.com/ZagoXD/modoclinica/pull/63), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-07](https://github.com/ZagoXD/modoclinica/issues/38) | CPF por dentista, disputa de cadastro, telefone compartilhado, maioridade, responsável, carteirinha protegida, notas e autoria de adendos. | [#58](https://github.com/ZagoXD/modoclinica/pull/58), [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#61](https://github.com/ZagoXD/modoclinica/pull/61), [#67](https://github.com/ZagoXD/modoclinica/pull/67), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-08](https://github.com/ZagoXD/modoclinica/issues/37) | Tabela de precedência com oito combinações, tarifa zero, falta de tarifa, elegibilidade e histórico de valor e duração. | [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#64](https://github.com/ZagoXD/modoclinica/pull/64), [#67](https://github.com/ZagoXD/modoclinica/pull/67), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-09](https://github.com/ZagoXD/modoclinica/issues/40) | Fechamento da agenda, limite da consulta por período, bloqueios globais e por unidade, sobreposição parcial, adjacência, margens e disputa entre reserva e bloqueio. | [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#63](https://github.com/ZagoXD/modoclinica/pull/63), [#64](https://github.com/ZagoXD/modoclinica/pull/64) |
| [QT-10](https://github.com/ZagoXD/modoclinica/issues/43) | Matriz de estados e papéis, mudança de horário, histórico com autoria, confirmação concorrente, avisos privados e leitura idempotente. | [#64](https://github.com/ZagoXD/modoclinica/pull/64), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-11](https://github.com/ZagoXD/modoclinica/issues/42) | Validação de representação, exportação de uso único e expirada, limites de titular, suporte limitado e reentrega de e-mail após falha no Mailpit. | [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#61](https://github.com/ZagoXD/modoclinica/pull/61), [#65](https://github.com/ZagoXD/modoclinica/pull/65), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-12](https://github.com/ZagoXD/modoclinica/issues/41) | Esquemas de DTOs, proxy Next, Problem Details, cookies, respostas vazias, origem, fuso e recuperação de formulário. | [#57](https://github.com/ZagoXD/modoclinica/pull/57), [#66](https://github.com/ZagoXD/modoclinica/pull/66), [#67](https://github.com/ZagoXD/modoclinica/pull/67) |
| [QT-13](https://github.com/ZagoXD/modoclinica/issues/44) | Chromium a 360, 768 e 1440 px, navegação por papel e teclado, revogação e fluxos críticos com a stack real. | [#59](https://github.com/ZagoXD/modoclinica/pull/59), [#64](https://github.com/ZagoXD/modoclinica/pull/64), [#66](https://github.com/ZagoXD/modoclinica/pull/66) |
| [QT-14](https://github.com/ZagoXD/modoclinica/issues/45) | Migração nova, atualização, rollback, reexecução, concorrência local, backup, restauração, prontidão e logs sanitizados. | [#61](https://github.com/ZagoXD/modoclinica/pull/61), [#63](https://github.com/ZagoXD/modoclinica/pull/63) |
| [QT-15](https://github.com/ZagoXD/modoclinica/issues/47) | Evidências xUnit e HTTP, limites de cobertura, teste unitário do gate, CI seletivo, suíte unitária Next e aceitação Playwright obrigatória. | [#60](https://github.com/ZagoXD/modoclinica/pull/60), [#62](https://github.com/ZagoXD/modoclinica/pull/62), [#66](https://github.com/ZagoXD/modoclinica/pull/66), [#68](https://github.com/ZagoXD/modoclinica/pull/68) |
| [QT-16](https://github.com/ZagoXD/modoclinica/issues/46) | Mutação dirigida, ensaio operacional e três repetições da aceitação em stacks limpas. | [#63](https://github.com/ZagoXD/modoclinica/pull/63) |

## Auditoria de regressões

- Quatro filtros de pacientes e agenda retornavam 200 com lista vazia para IDs externos à clínica. Agora o contrato exige 404. [PR #58](https://github.com/ZagoXD/modoclinica/pull/58)
- O navegador mostrava os códigos de agendamento e confirmação na área de avisos. A jornada reproduziu a falha e passou após o ajuste dos rótulos. [Falha reproduzida](https://github.com/ZagoXD/modoclinica/actions/runs/47373263240/job/145181605579) [PR #64](https://github.com/ZagoXD/modoclinica/pull/64)
- Os contratos HTTP e o navegador agora usam bancos e caixas de e-mail independentes. A execução compartilhada alterava a senha e o registro de MFA usados pelos outros testes. [PR #57](https://github.com/ZagoXD/modoclinica/pull/57)

As medições usam dados sintéticos. O aceite de hospedagem, TLS, Resend e controles no ambiente implantado segue no [milestone de produção](https://github.com/ZagoXD/modoclinica/milestone/2).

## Reestruturação do frontend

A entrega de FE-01 a FE-14 mantém as 23 jornadas Playwright em Chromium e combina 185 testes locais de unidade e de componente no Vitest. As stories usam MSW e verificações de acessibilidade com axe. As jornadas de aceitação usam Next.js, API C#, PostgreSQL e Mailpit, e publicam capturas para revisão em desktop e celular nos temas claro e escuro. [Plano do frontend](plano-frontend-modoclinica.md#tarefas) · [CI e artefatos da entrega](https://github.com/ZagoXD/modoclinica/pull/89/checks)

| Cobertura V8 do frontend | Resultado medido localmente | Mínimo exigido |
|---|---:|---:|
| Linhas | 100% (803/803) | 95% |
| Ramificações | 98,70% (761/771) | 95% |
| Funções | 99,52% (416/418) | 95% |
| Instruções | 99,77% (888/890) | 95% |

O CI exige o piso no conjunto, em cada módulo e no design system. Também exige pelo menos 95% das linhas e ramificações alteradas no PR. A configuração final encerra as exclusões temporárias. O build independente do Storybook passa com `npm run build-storybook`.

A revisão das capturas encontrou um escurecimento temporário dos botões ao mudar o tema. Em Chromium, o teste de regressão verifica que a cor muda sem transição e que o botão respeita a preferência por movimento reduzido.
