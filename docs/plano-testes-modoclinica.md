# Qualidade e regressão da Modo Clínica

A suíte precisa detectar regressões da plataforma mesmo quando quem altera o código tem pouco contexto sobre o produto. O [milestone no GitHub](https://github.com/ZagoXD/modoclinica/milestone/1) organiza a expansão, a medição e a regra de aceite para cada PR. A implementação acontece em entregas pequenas, com dados sintéticos e a stack local da 1.0.

## Ponto de partida e meta

A base tem 15 testes unitários C#, 8 testes de contrato HTTP com PostgreSQL, 5 jornadas Playwright e 6 testes do seletor de CI. Cada teste HTTP atual pode exercitar várias regras dentro de uma mesma execução. O primeiro trabalho mede a cobertura real e separa esses casos no inventário. [CI da base](https://github.com/ZagoXD/modoclinica/actions/runs/47320887084)

Um caso conta separadamente quando tem requisito, entrada ou pré-condição e resultado próprios. A matriz pode chegar a **1.000 ou mais cenários distintos** com papéis, combinações e limites legítimos. A entrega é medida pela cobertura das regras e pela capacidade de detectar regressões, com a contagem como indicador complementar.

| Critério de saída | Meta inicial |
|---|---|
| Regras críticas da 1.0 | 100% das regras P0 ligadas a casos automatizados e evidência. |
| Linhas alteradas | Pelo menos 85% de cobertura no código executável coberto pelo gate. |
| Ramificações alteradas | Pelo menos 80%, subindo para 90% em módulos críticos. |
| Cobertura acumulada | Preservar o piso medido por módulo e elevar o piso quando houver ganho sustentado. |
| Mutação dirigida | Alvo inicial de 80% nos trechos críticos selecionados. Registrar mutantes equivalentes e exceções com justificativa e prazo. |
| Reprodutibilidade | Três execuções completas consecutivas em stack limpa, com comandos e versões reproduzíveis. |
| Tempo de feedback | Meta inicial de 10 minutos p95 para o CI de PR. Medir tempos por camada e reservar carga extensa, mutação e combinações de navegadores para a bateria completa. |

São P0 as regras de isolamento e autorização, sessão e MFA, integridade de agenda e preço, direitos de titulares e dados sensíveis. O QT-01 mede a base. O QT-15 transforma metas verificáveis em gates. O QT-16 ratifica limiares com a evidência do projeto.

## Como escolher e combinar os casos

Consulte o [inventário da 1.0](inventario-testes-modoclinica.md) para os IDs das famílias de testes, suas operações e os requisitos relacionados.

- Para cada regra, levantar sucesso, entradas negativas, fronteiras, estados e transições. Para ACL, incluir papel, escopo, titular/dentista e resultado da tentativa. Para concorrência e repetição, verificar primeiro e segundo efeitos no banco.
- Usar tabelas de decisão para preços, estados e papéis. Aplicar partições de equivalência para valores, datas, textos, CPF e paginação. Usar combinações representativas em entradas independentes e cobertura completa nas interseções críticas.
- Usar teste unitário para regras puras e datas controladas. Usar PostgreSQL real para integridade, isolamento, disputa e migrations. Usar OpenAPI e contrato HTTP para compatibilidade. Usar teste de componente para estados e comportamento do cliente. Usar navegador para jornadas que cruzam camadas.
- Testes de propriedade verificam invariantes, como ausência de sobreposição de consultas válidas e preservação da regra de preço. Testes de mutação medem se as asserções detectam mudanças nas decisões críticas.
- Usar fixtures pequenas, independentes e sintéticas, com relógio e seeds controláveis. Sincronizar concorrência por barreiras e esperar eventos observáveis nas jornadas. Testes de integração validam resposta, persistência e ausência de efeitos indevidos.
- Em segurança e privacidade, verificar permissões, mascaramento, auditoria, cabeçalhos, expiração e conteúdo dos relatórios com dados sintéticos. A verificação condicionada à infraestrutura real segue no [roteiro de aceite](aceite-local-modoclinica-1.0.md#pendências-para-hospedagem-e-uso-de-dados-reais).

Cada entrada da matriz deve registrar ID do caso, requisito, módulo, prioridade, papel/tenant quando aplicável, condição inicial, entrada, resultado esperado, camada, observações de estado e caminho do teste. O inventário liga requisitos a mais de uma camada somente quando cada camada verifica um risco diferente.

## Regra para mudanças a partir deste plano

1. Na issue, declarar o comportamento novo ou alterado e listar os casos de aceite. Associar a regra original em correções e refatorações.
2. No PR, apontar os testes adicionados ou atualizados, o comando reproduzível e o resultado. Para correção, demonstrar a regressão antes da mudança e a correção depois. Em refatorações, evidenciar a preservação do comportamento.
3. Durante a revisão, verificar que as asserções cobrem o comportamento, a persistência e o escopo relevantes. Tratar exceção como decisão explícita, com motivo, evidência equivalente e responsável. Caso crítico quebrado impede merge.
4. Agentes de IA devem ler e seguir o [contrato obrigatório de testes](../AGENTS.md) antes de alterar código. Use a issue e os IDs da matriz para selecionar casos. Registre no PR as mesmas evidências exigidas para mudanças humanas e revise os testes como código de produto.
5. Manter o CI seletivo. Arquivos de documentação seguem o fluxo leve. Mudanças no código executam as suítes pertinentes e a regressão integrada quando afetarem o contrato C#/Next.js. Suíte completa disponível sob demanda e em execução periódica. O check agregado falha quando um job exigido não entrega evidência válida.

A política de issue e PR é verificada na revisão. O check obrigatório de .NET já exige que o relatório xUnit exista e que todos os casos tenham passado. O primeiro gate de cobertura protege `Actor`, `Authenticator`, `BillingRules` e `PatientRules` com 85% de linhas novas ou alteradas e 90% de ramificações alteradas. O piso total por arquivo impede regressão fora do diff. Os relatórios xUnit e Cobertura ficam disponíveis como artefatos do CI.

O job de cobertura da API combina as execuções xUnit e HTTP para medir linhas e ramificações novas ou alteradas no C#. O gate exige 85% das linhas executáveis e 80% das ramificações, com 90% nas regras de identidade, clínicas e assinatura. O relatório exclui os arquivos em `obj/`, incluindo o código OpenAPI gerado com nomes dependentes do diretório de build. O CI seletivo preserva o check agregado e dispensa a instrumentação C# quando só o frontend muda. Playwright verifica os fluxos do navegador. O QT-16 verifica os gates com falha controlada, estabiliza a suíte e registra os resultados.

O relatório deve separar casos aprovados, falhas, dispensas por escopo, instabilidades e casos em quarentena. Toda quarentena tem issue, responsável e prazo. Verificações P0 continuam obrigatórias. Os relatórios de cobertura do diff excluem apenas código gerado ou declarativo com justificativa versionada.

O workflow **Extended quality** roda sob demanda e semanalmente. Ele repete três vezes a aceitação em stacks limpas, alterna a ordem dos contratos HTTP, mede carga e recuperação com dados sintéticos e valida mutações específicas em uma cópia descartável do commit. A execução verifica primeiro os testes contra o código original. Falhas de build ou de infraestrutura são erros de execução, com tratamento distinto de uma mutação detectada por uma asserção.

## Próxima meta de cobertura da API

A [medição consolidada](evidencias-testes-modoclinica-1.0.md#resultados-medidos) registrou 96,2% das linhas e 81,2% das ramificações. A meta de evolução é chegar a pelo menos **95% de ramificações**, preservando ou elevando a cobertura de linhas. Com o denominador atual, isso significa exercitar mais 158 das 215 ramificações descobertas. Os módulos `Clinics` e `Identity` concentram 203 delas. [Artefatos da medição](https://github.com/ZagoXD/modoclinica/actions/runs/47379604601)

Comece pelos casos descobertos de ciclo de consultas, dentistas, pacientes, preços e identidade. Para cada cenário alcançável, vincule a decisão a um requisito e verifique o resultado e os efeitos persistidos quando aplicável. Registre separadamente casos que exigem simulação de uma falha externa e caminhos que a análise demonstrar serem inalcançáveis. Compare os resultados com o mesmo escopo de instrumentação. Eleve os pisos por módulo após ganhos reproduzíveis no CI.

## Etapas do milestone

### Execução local

Use `dotnet test backend-dotnet/Odonto.slnx -c Release` com o SDK indicado em `backend-dotnet/global.json`. O filtro pode ser passado com `--filter FullyQualifiedName~PatientRulesTests`.

Com Docker ativo e, para navegador, `npm ci` e `npx playwright install chromium` executados em `frontend`, rode na raiz:

```shell
python backend-dotnet/tests/run_stack.py http -v
python backend-dotnet/tests/run_stack.py http -v SessionContract
python backend-dotnet/tests/run_stack.py --coverage ./http-coverage.json http -v
python backend-dotnet/tests/run_stack.py browser --grep "dentistas"
python backend-dotnet/tests/run_stack.py all
npm --prefix frontend run test:unit
```

Cada suíte inicia um projeto Compose exclusivo, com PostgreSQL e Mailpit descartáveis. A bateria completa recria a stack entre HTTP e navegador, pois os dois exercitam redefinição de senha da mesma conta sintética. Para executar em paralelo, passe `--port` antes da suíte com uma faixa diferente, como `--port 18180`. Cada execução usa três portas consecutivas. O CI executa cada suíte em um job isolado com esse mesmo script.

Fundação e medição começam primeiro. A automação inicial de CI pode avançar quando a base de testes estiver pronta. Domínios independentes podem ser implementados em PRs distintos. O aceite final reúne a matriz, o gate e a estabilidade.

| Tarefa | Entrega | Etapa | Depende de |
|---|---|---|---|
| [QT-01](https://github.com/ZagoXD/modoclinica/issues/32) | Inventariar regras e mapear requisitos para casos | Fundação | Nenhuma |
| [QT-02](https://github.com/ZagoXD/modoclinica/issues/34) | Criar infraestrutura determinística para testes | Fundação | QT-01 |
| [QT-03](https://github.com/ZagoXD/modoclinica/issues/35) | Testar autenticação, sessões, MFA e recuperação | Cobertura de domínio | QT-01, QT-02 |
| [QT-04](https://github.com/ZagoXD/modoclinica/issues/33) | Testar isolamento multi-tenant e matriz de permissões | Cobertura de domínio | QT-01, QT-02 |
| [QT-05](https://github.com/ZagoXD/modoclinica/issues/36) | Testar site comercial, planos, billing simulado e provisionamento | Cobertura de domínio | QT-01, QT-02 |
| [QT-06](https://github.com/ZagoXD/modoclinica/issues/39) | Testar unidades, clínicas, profissionais e expediente | Cobertura de domínio | QT-01, QT-02 |
| [QT-07](https://github.com/ZagoXD/modoclinica/issues/38) | Testar pacientes, responsáveis, notas e busca privada | Cobertura de domínio | QT-01, QT-02 |
| [QT-08](https://github.com/ZagoXD/modoclinica/issues/37) | Testar catálogo, convênios e composição de preços | Cobertura de domínio | QT-01, QT-02 |
| [QT-09](https://github.com/ZagoXD/modoclinica/issues/40) | Testar disponibilidade, bloqueios e concorrência da reserva | Cobertura de domínio | QT-01, QT-02, QT-06, QT-08 |
| [QT-10](https://github.com/ZagoXD/modoclinica/issues/43) | Testar ciclo da consulta, histórico e notificações | Cobertura de domínio | QT-01, QT-02, QT-09 |
| [QT-11](https://github.com/ZagoXD/modoclinica/issues/42) | Testar privacidade, suporte, auditoria e fila de e-mail | Cobertura de domínio | QT-01, QT-02, QT-04 |
| [QT-12](https://github.com/ZagoXD/modoclinica/issues/41) | Testar contratos da API, cliente Next.js e acessibilidade de componentes | Integração | QT-01, QT-02 |
| [QT-13](https://github.com/ZagoXD/modoclinica/issues/44) | Expandir jornadas de navegador por papel e viewport | Integração | QT-02, QT-03, QT-04, QT-05, QT-07, QT-09, QT-10, QT-11, QT-12 |
| [QT-14](https://github.com/ZagoXD/modoclinica/issues/45) | Testar migrações, performance, recuperação e observabilidade | Integração | QT-02, QT-09, QT-11 |
| [QT-15](https://github.com/ZagoXD/modoclinica/issues/47) | Impor testes de novas mudanças no CI e na revisão | Entrega contínua | QT-01, QT-02 |
| [QT-16](https://github.com/ZagoXD/modoclinica/issues/46) | Calibrar métricas, testar mutações e fechar o milestone | Entrega contínua | QT-03, QT-04, QT-05, QT-06, QT-07, QT-08, QT-09, QT-10, QT-11, QT-12, QT-13, QT-14, QT-15 |

Referências de implementação. [Cobertura no .NET](https://learn.microsoft.com/dotnet/core/testing/unit-testing-code-coverage) · [Boas práticas Playwright](https://playwright.dev/docs/best-practices) · [Configuração de mutação para .NET](https://stryker-mutator.io/docs/stryker-net/configuration/)
