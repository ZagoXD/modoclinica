# Backlog de cobertura de cenários do Storybook

**Status** · Escopo aprovado. O histórico da implementação e o aceite por tarefa ficam no [milestone do GitHub](https://github.com/ZagoXD/modoclinica/milestone/3).

## Diagnóstico

No commit `991c6df`, o catálogo tinha **131 stories** e a suíte de componentes passou **131/131** no Chromium. O gate de presença encontra **46 componentes públicos**. Esses números medem presença e os testes já escritos. A mesma story pode cobrir vários estados, e uma asserção de renderização pode passar sem testar a ação do usuário.

| Interação reproduzida no Storybook local | Evidência no navegador | Tarefa |
|---|---|---|
| **Acesso → Verificação em duas etapas → Autenticador configurado**, preencher e clicar em **Verificar** | `POST /api/v1/auth/mfa/verify` sem handler MSW. O componente mostra “Não foi possível concluir a operação.” | SB-02, SB-12 |
| **Acessos → Ações da conta → Convite pendente**, clicar em **Reenviar convite** | `POST /api/v1/clinic/users/recepcao-qa/reissue` sem handler MSW e o mesmo alerta. | SB-02, SB-13 |
| **Privacidade → Ações do protocolo → Identidade verificada**, clicar em **Preparar exportação** | `POST /api/v1/privacy/requests/protocolo-qa/export` sem handler MSW e o mesmo alerta. | SB-02, SB-15 |

As reproduções usaram dados sintéticos, com o Storybook separado do app. As três falhas foram confirmadas. Os demais controles sem ação exercitada são pontos para auditoria durante SB-02.

Durante a implementação, dois testes também reproduziram falhas da interface. Um conflito de agenda sem horários alternativos retirava o formulário e levava junto a mensagem da API. A regra base de CSS também tinha precedência sobre a borda de erro de alguns inputs, mesmo com `aria-invalid` correto. Os testes passaram depois de manter o alerta no estado sem vagas e ajustar a regra de estilo. As outras transições de agenda e os temas continuam nas suítes de regressão.

Stories como **Erro da API** do ActionForm ou **Erro** da DataTable exibem falhas intencionais. Elas documentam o retorno que o produto deve fornecer. Um erro esperado tem causa, mensagem e comportamento afirmados. Uma exceção técnica, uma chamada acidental ou uma apresentação divergente reprovam o teste.

### Inventário por área

| Área | O que funciona no catálogo atual | O que a revisão deve completar |
|---|---|---|
| Controles | Átomos agrupados em padrão, teclado, inválido, desabilitado e texto longo. Field mostra rótulo, ajuda e erro. | Estados por controle e por tipo, como vazio, preenchido, senha mascarada, seleção múltipla e correção real de validação. |
| Ações e indicadores | Variantes e teclas de Button, bloqueio no envio, selos de estado. IconButton, Icon e Spinner são apresentados em grupos. | Semântica e estados aplicáveis dos ícones, botão de ícone, foco, movimento reduzido e fim do progresso. |
| Feedback e abas | Alert, Skeleton, SkeletonText, Wait, Fault, Items, EmptyState e Tabs já aparecem em grupos com vários casos. | Transições, retry e asserções de exclusão entre estados. Verificar anúncio único, texto longo, estado persistente e entradas dinamicamente desabilitadas conforme suporte. |
| Organismos e templates | Tabela, diálogo, seções e layouts já têm vários exemplos. O menu móvel tem teste de foco. | Estados e composição responsiva faltantes. Exercitar melhor ações de linha, navegação pública e do painel e o cruzamento com temas e preferências. |
| Formulários e infraestrutura | ActionForm, Editor, sessão e useResource têm casos de sucesso, falha e parte das transições. | Completar o ciclo visível de retry, apenas leitura, reenvio, erros de escrita, troca de contexto e carregamentos relevantes. |
| Domínio | 20 stories isoladas cobrem parte dos estados de 15 componentes. As 34 stories de módulos exercitam as 14 telas em composições mais amplas. | Completar cenários visuais por componente e simular cada ação habilitada. Preservar as jornadas existentes. |

As tarefas SB-03 a SB-15 detalham os **29 componentes do design system**, **15 componentes de domínio** e **2 formulários compartilhados**. Incluem também as 14 telas para validar as composições. O [inventário de testes](inventario-testes-modoclinica.md) continua como referência para CP, UI, ID, PA, AG, AT, EQ, PC, CM e GV.

## Critérios comuns

- O caso representa um estado suportado, um comportamento observável ou um risco real. Use stories separadas para estados visualmente distintos ou caminhos de navegação. Variantes equivalentes podem compartilhar uma galeria ou um teste parametrizado se cada caso for identificado e afirmado.
- Marque na matriz o que já existe, o que precisa de story e o que é inaplicável, com motivo. Um componente usado com vários valores de uma prop não exige o produto cartesiano de todos os temas, larguras, papéis e props. Cubra as combinações em que layout, semântica, permissão ou resultado mudem.
- A story de inspeção deve manter o estado indicado no título. Quando o `play` muda esse estado, dê um nome de jornada ou preserve um exemplo visual separado. Erros esperados têm nome explícito, fixture local e teste de mensagem, finalização, e recuperação quando aplicável.
- Cada ação habilitada tem um comportamento testável. Use `play` e nomes acessíveis para verificar interação, resposta, ausência de chamada indevida e efeito no estado. Use MSW com método e rota explícitos, dados sintéticos e estados isolados. Controle relógio ou atraso quando necessário. Nenhuma story depende da API real.
- O teste do catálogo verifica que cada entrada abre, não tem exceção inesperada, funciona com a rede simulada e passa pelo axe. Verifique teclado, foco, contraste, conteúdo longo e temas/viewport onde aplicável. Estado de autenticação, preço, privacidade e isolamento continua tendo prova integrada no Playwright e no contrato HTTP.
- Não criar comportamento de produto para preencher a matriz. O exemplo de borda de erro já existe em certos campos. Uma animação de tremor, se desejada, exige decisão visual separada e teste de movimento reduzido.
- Preservar os IDs dos exemplos já usados pela equipe quando possível, o gate existente de presença e a cobertura de 95%. As tarefas são para ambiente local e CI, com Storybook fora do Docker Compose.

## Sequência proposta

SB-01 define a matriz e SB-02 reproduz e trata as falhas técnicas. As entregas SB-03 a SB-15 avançam por área, com foco inicial nos problemas confirmados de MFA, acessos e privacidade. SB-16 fecha o inventário e torna a verificação completa obrigatória.

| ID | Tarefa | Issue |
|---|---|---|
| SB-01 | Inventariar cenários e criar o gate de rastreabilidade | [#92](https://github.com/ZagoXD/modoclinica/issues/92) |
| SB-02 | Eliminar falhas técnicas nas ações e testar o catálogo em Chromium | [#93](https://github.com/ZagoXD/modoclinica/issues/93) |
| SB-03 | Completar estados dos controles e do campo rotulado | [#94](https://github.com/ZagoXD/modoclinica/issues/94) |
| SB-04 | Completar botões, ícones e indicadores | [#95](https://github.com/ZagoXD/modoclinica/issues/95) |
| SB-05 | Completar feedback, listas, esqueletos e abas | [#96](https://github.com/ZagoXD/modoclinica/issues/96) |
| SB-06 | Completar organismos, layouts e navegação | [#99](https://github.com/ZagoXD/modoclinica/issues/99) |
| SB-07 | Completar formulários compartilhados e comportamento de recursos | [#98](https://github.com/ZagoXD/modoclinica/issues/98) |
| SB-08 | Completar agenda, cotação, detalhes e bloqueios | [#97](https://github.com/ZagoXD/modoclinica/issues/97) |
| SB-09 | Completar cadastro e ficha de pacientes | [#101](https://github.com/ZagoXD/modoclinica/issues/101) |
| SB-10 | Completar clínica, expediente e equipe | [#103](https://github.com/ZagoXD/modoclinica/issues/103) |
| SB-11 | Completar catálogo, convênios e tarifas | [#102](https://github.com/ZagoXD/modoclinica/issues/102) |
| SB-12 | Completar login, MFA, recuperação e convites | [#100](https://github.com/ZagoXD/modoclinica/issues/100) |
| SB-13 | Completar acessos da clínica e assinatura simulada | [#104](https://github.com/ZagoXD/modoclinica/issues/104) |
| SB-14 | Completar site comercial, painel e notificações | [#107](https://github.com/ZagoXD/modoclinica/issues/107) |
| SB-15 | Completar privacidade e operação da plataforma | [#106](https://github.com/ZagoXD/modoclinica/issues/106) |
| SB-16 | Fechar o inventário e tornar a validação completa obrigatória | [#105](https://github.com/ZagoXD/modoclinica/issues/105) |

## Evidências da implementação

O catálogo passou de 131 para 184 stories. O manifesto em `frontend/.storybook/scenarios.json` reúne os casos por ID da story. O relatório do verificador lista o arquivo, os casos, a largura e a causa de eventual falha. Os testes unitários do verificador exercitam entrada ausente, caso duplicado, story ignorada, erro JavaScript, ausência de handler e HTTP simulado. O CI cruza a matriz com o relatório Vitest e abre as stories do build estático em contextos isolados no Chromium.

| Área | Cenários acrescentados e regressão preservada |
|---|---|
| Controles e feedback | Campo vazio, texto, senha, tipos nativos, correção da borda inválida, somente leitura, opções bloqueadas, seleção múltipla, teclado, ícones, progresso, transições de erro, espera e vazio. |
| Formulários e composição | Submissão sem campo obrigatório bloqueada, dados preservados após falha, retry, erro de escrita no editor e os exemplos responsivos preexistentes, agora abertos na largura correta pelo verificador estático. |
| Agenda e pacientes | Reserva particular e de convênio, tarifa zero e ausente, conflito sem alternativas, bloqueios, ficha somente leitura, responsável editado, histórico com troca de data, adendo e CPF duplicado. |
| Clínica, equipe e catálogo | Correção de fuso, expediente atualizado ou vazio, dentista sem vínculo em leitura e tarifa zero inativa. Preservados os testes integrados de feriados, unidades, expediente e catálogo. |
| Acesso, site e painel | MFA com erro simulado e retry, link expirado, confirmação de senha, convite, assinatura em carência, retorno do interesse, planos e notificações com vazio e recuperação. |
| Privacidade e operação | Preparação e download de exportação, expiração simulada, protocolo de correção e encerrado, clínicas e interesses vazios, diagnóstico com concessão e falha simulada de leitura. |

[Verificação do catálogo e correções de mocks](https://github.com/ZagoXD/modoclinica/pull/109) · [Casos de borda e correções de interface](https://github.com/ZagoXD/modoclinica/pull/110)

## Tarefas detalhadas

### SB-01 · Inventariar cenários e criar o gate de rastreabilidade

**Objetivo** · Fazer um caso aprovado ter identificação e evidência rastreável, inclusive quando for coberto por story agrupada.

**Escopo** · Os 46 componentes públicos, 14 telas de domínio e as stories de sessão e `useResource`. Base em `src/design-system`, `src/modules`, `src/shared/forms`, `frontend/.storybook` e no inventário CP/UI.

**Arquitetura** · Ampliar a verificação existente `storybook:check` e reconciliar a matriz versionada com o índice produzido pelo Storybook e o resultado Vitest. Usar IDs estáveis e modelos do repositório. Manter o check de símbolo atual.

**Casos a validar**

- [ ] Inventariar componente/tela, requisito, estado inicial, entrada, papel quando relevante, ação, resultado, ID de story, tipo de validação e status. Registrar se o caso já está coberto, é lacuna ou é inaplicável com motivo.
- [ ] Criar verificação para ausência de caso exigido, ID duplicado, story apagada/renomeada, story ignorada, ID sem execução e referência a story de outro componente sem vínculo. Cobrir story individual, agrupamento legítimo e tipo/arquivo auxiliar fora do escopo.
- [ ] Separar estado aprovado ainda pendente dos estados já cobrados durante a migração. Impedir novas lacunas nos componentes alterados e concluir a adoção no SB-16. Preservar todos os gates atuais durante o rollout.

**Aceite adicional**

- [ ] Fixture pequena demonstra que remoção de story e ID órfão falham com mensagem contendo componente e caso.
- [ ] Uma story agrupada válida passa, inclusive quando cobre estados de mais de um componente com asserções identificáveis.
- [ ] Relatório reproduzível lista cobertura por cenário e entradas pendentes, sem equiparar presença a comportamento.

**Dependências** · Nenhuma no milestone.

### SB-02 · Eliminar falhas técnicas nas ações e testar o catálogo em Chromium

**Objetivo** · Garantir que uma story abra e aceite as ações que oferece sem erro acidental, e que uma falha simulada mostre a reação esperada.

**Escopo** · Stories e fixtures de todos os módulos. Começar por `Verification`, `UserActions` e `ProtocolActions` com regressões confirmadas. VT/Storybook, axe, MSW e Playwright do catálogo estático.

**Arquitetura** · Manter mocks MSW sintéticos por story, handlers explícitos por método e caminho e estado isolado por execução. Reaproveitar Vitest Browser e Playwright. Executar o índice servido por build estático local em origem separada do app. Coletar console, `pageerror`, rejeições e requisições não previstas com ID da story.

**Casos a validar**

- [ ] Reproduzir no Chromium as três chamadas já confirmadas. `POST /api/v1/auth/mfa/verify`, `POST /api/v1/clinic/users/recepcao-qa/reissue` e `POST /api/v1/privacy/requests/protocolo-qa/export`. Auditar também os controles habilitados de consulta, expediente, tarifa, equipe, paciente, notas, notificações e demais componentes que enviam dados.
- [ ] Exercitar cada ação habilitada via `play` no cenário adequado, conferindo URL/método/corpo e resultado visível quando houver API. Usar feedback de sucesso, formulário alterado ou lista recarregada como evidência. Story somente visual com controle mutável deve ter mock navegável ou apresentar a versão realmente somente leitura.
- [ ] Tratar erro esperado como fixture com status e mensagem definidos, texto esperado, tentativa ou recuperação aplicável. Deixar falhas JS, import, React, service worker, API sem handler e artefatos estáticos faltando visíveis e fatais. Distinguir a resposta HTTP negativa esperada de falha técnica com validação por caso.
- [ ] Caso manual: abrir pelo menu e URL direta, usar voltar/recarregar, trocar de story e repetir em outra sessão. Conferir isolamento de mocks e de estado. Coletar screenshot e log por ID quando houver problema.

**Aceite adicional**

- [ ] As três regressões falham antes e passam depois, clique na story de sucesso não acaba no alerta genérico.
- [ ] Uma fixture de teste com handler ausente e outra com erro de render falham no verificador. Um 4xx simulado e afirmado permanece verde.
- [ ] Todo ID do índice é navegável. As ações que mexem em estado têm validação determinística e as rotas externas ao Storybook ficam fora do sandbox de teste.

**Dependências** · Nenhuma no milestone.

### SB-03 · Completar estados dos controles e do campo rotulado

**Objetivo** · Mostrar entradas reais separadamente e verificar edição, semântica e acessibilidade.

**Escopo** · `Input`, `Textarea`, `Select`, `Checkbox`, `Radio` e `Field`. CP-08 e CP-10.

**Arquitetura** · Átomos e moléculas atuais. Usar `Field` quando a descrição e o erro fazem parte da experiência. Usar `<form>` real para validar o comportamento nativo de obrigatoriedade.

**Casos a validar**

- [ ] Para `Input`, cobrir vazio com rótulo e placeholder opcional, preenchido com texto, senha mascarada (`type=password`), e-mail válido/inválido, tipos de telefone, número, data, hora e datetime quando usados no produto, obrigatório vazio, foco, `readOnly`, desabilitado, limpar/editar, valor ou rótulo longo, erro com borda semântica e recuperação após correção.
- [ ] Para `Textarea`, cobrir vazia, multilinha, texto e rótulo longos, limite implementado, erro, obrigatório, foco, somente leitura e desabilitada, comportamento de redimensionamento sem overflow.
- [ ] Para `Select`, cobrir vazio com placeholder, opção preselecionada, troca com teclado, opção desabilitada, seletor desabilitado, inválido, opções longas e múltipla com zero/uma/várias selecionadas, sem placeholder duplicado em múltipla.
- [ ] Para `Checkbox`, cobrir marcado, desmarcado, alternância por rótulo/Espaço, obrigatório não marcado, desabilitado marcado/desmarcado e rótulo longo. Incluir indeterminado apenas se o componente realmente suportar esse estado.
- [ ] Para `Radio`, cobrir grupo sem seleção, seleção inicial e troca por teclado, opção desabilitada ignorada, grupo desabilitado, obrigatório, rótulo longo e grupo nomeado.
- [ ] Para `Field`, cobrir rótulo simples, obrigatório e opcional, ajuda, erro e ambos, grupos/controles adjacentes com IDs distintos, erro que desaparece depois da correção, anúncio e vínculo por `aria-describedby` e `aria-invalid`.

**Aceite adicional**

- [ ] Controles são encontrados pelo rótulo, senha continua mascarada e erro vincula texto ao campo, com semântica além da cor.
- [ ] Estados legíveis nos temas claro/escuro e em 360 px. Interações de teclado e impossibilidade de editar campo bloqueado foram testadas.
- [ ] Animação de erro e controles de revelar senha entram somente se o comportamento existir e for aprovado. Cobrir movimento reduzido quando aplicável.

**Dependências** · SB-01, SB-02

### SB-04 · Completar botões, ícones e indicadores

**Objetivo** · Demonstrar ações e estados visuais relevantes e verificar como teclado, foco e falhas de estado se comportam.

**Escopo** · `Button`, `IconButton`, `Icon`, `Spinner`, `Badge`, `StatusBadge`. CP-07 e CP-09.

**Arquitetura** · Organizar por componente na camada de átomos, reaproveitando variantes e tokens. Separar exemplos estáveis das interações.

**Casos a validar**

- [ ] Para `Button`, cobrir primário/secundário/ghost/perigo, pequeno/médio/grande por amostragem de bordas, hover/foco/ativo, clique/Enter/Espaço, `button` dentro de form e `submit`, desabilitado, enviando com/sem rótulo customizado, fim do envio, texto longo.
- [ ] Para `IconButton`, cobrir nome acessível com apenas ícone visível, tamanhos/variantes usados, interação e foco, desabilitado, alvo tocável em celular e carregamento se exposto pelas props.
- [ ] Para `Icon`, cobrir galeria dos sete nomes suportados, tamanho/alinhamento junto ao texto e SVG decorativo oculto da árvore acessível.
- [ ] Para `Spinner`, cobrir pequeno e médio, isolado junto do texto de status e dentro de botão, movimento normal e reduzido, anúncio único pela composição.
- [ ] Para `Badge`, cobrir todos os tons suportados, tom padrão e texto longo. `StatusBadge`: todos os estados publicados que entram na UI, fallback de valor desconhecido retornado pela API e comportamento de texto longo.

**Aceite adicional**

- [ ] Cores/tamanhos usam tokens e mantêm contraste em claro e escuro. SVG decorativo nunca substitui o nome da ação.
- [ ] Bloqueio durante envio impede submissão repetida e existe evidência de reabilitação ou ação concluída. Casos existentes são reaproveitados.

**Dependências** · SB-01, SB-02

### SB-05 · Completar feedback, listas, esqueletos e abas

**Objetivo** · Distinguir carregamento, falta de dados, falha e recuperação em todos os componentes de feedback.

**Escopo** · `Alert`, `EmptyState`, `Fault`, `Items`, `Skeleton`, `SkeletonText`, `Tabs`, `Wait`. CP-01, CP-11 e CP-12.

**Arquitetura** · Stories de moléculas com dados e ações sintéticas. Manter alert/status de acordo com semântica, preferências de movimento do browser e foco nativo.

**Casos a validar**

- [ ] Para `Alert`, cobrir info/sucesso/aviso/erro, texto e título opcionais conforme contrato, texto longo, ação acionável/retry, modo estático e contagem de anúncio.
- [ ] Para `EmptyState`, cobrir texto padrão quando houver, título, descrição com/sem ação, texto longo e ação por teclado. `Fault`: sem erro, erro padrão, mensagem da API e erro desconhecido, recuperação no consumidor responsável.
- [ ] Para `Items`, cobrir dados ausentes durante carga, lista vazia padrão/customizada, preenchida com uma ou várias linhas e estado antes/depois de atualização, estado errado não substitui lista anterior quando consumidor assim determina.
- [ ] Para `Skeleton`, cobrir tamanhos/apresentações reais, puramente decorativo. `SkeletonText`: uma e várias linhas e rótulo longo/customizado, espera sob movimento reduzido, anúncio único. `Wait`: rótulo padrão e específico, sem duplicação com esqueleto/alerta.
- [ ] Para `Tabs`, cobrir um item, múltiplos, inicial padrão/explícita, modo controlado, clique, setas/Home/End, item desabilitado, todas desabilitadas, conteúdo longo e manutenção do estado/foco ao trocar. Se alteração dinâmica estiver no contrato, seleção da primeira opção válida.

**Aceite adicional**

- [ ] Cada estado é localizável por nome e papel acessível. Os estados mutuamente exclusivos têm asserções de ausência.
- [ ] Texto longo, teclado, ausência de salto de foco e recuperação aparecem nas stories onde impactam o uso real.

**Dependências** · SB-01, SB-02

### SB-06 · Completar organismos, layouts e navegação

**Objetivo** · Validar composição e navegação no menu, nos formulários e nos layouts de tabela e diálogo.

**Escopo** · `Card`, `Section`, `PageHeader`, `DataTable`, `Dialog`, `PageLayout`, `FormLayout`, `AppShell`, `PublicShell`. CP-02 e CP-13 a CP-17.

**Arquitetura** · Organismos e templates atuais. Matriz 360/768/1440 px nos dois temas para áreas de risco, densidade conforme mudança real de layout. Usar elementos semânticos e testes de foco.

**Casos a validar**

- [ ] `Card`, `Section` e `PageHeader`: região nomeada, nível semântico adequado, texto comprido, descrição e ações opcionais, quebra de ações no celular, semântica preservada.
- [ ] Para `DataTable`, cobrir com linhas, vazio padrão ou com ação, carregamento, erro, atualização, cabeçalho e legenda, coluna longa, rolagem somente na tabela, ação de linha por teclado e foco na região rolável.
- [ ] Para `Dialog`, cobrir fechado, aberto com/sem descrição e rodapé, foco inicial/preso/devolvido, fechar por Escape, botão e formulário nativo, conteúdo longo, comportamento de movimento reduzido.
- [ ] Para `PageLayout`, cobrir conteúdo simples, coluna complementar nomeada e empilhamento em celular, títulos e ações sem overflow. `FormLayout`: normal, envio ocupado/desabilitado, retorno de sucesso/erro e habilitação posterior.
- [ ] Para `AppShell`, cobrir menu e link atual no desktop, menu móvel abre/fecha e devolve foco, subrotas e links condicionados ao papel na composição, texto longo, botões de sessão e contraste na troca de tema. `PublicShell`: header, links públicos e rodapé em celular e desktop e labels longos.

**Aceite adicional**

- [ ] Axe, teclado e foco passam nos consumidores. Nenhuma rolagem horizontal em página para combinações de risco. Story de tabela prova rolagem contida.
- [ ] A matriz nos dois temas preserva a cobertura de larguras e não duplica combinações sem mudança verificável.

**Dependências** · SB-01, SB-02

### SB-07 · Completar formulários compartilhados e comportamento de recursos

**Objetivo** · Documentar os estados de formulários e as transições de dados que vários módulos reutilizam.

**Escopo** · `ActionForm`, `Editor`, stories de `useResource` e sessão. CP-03, CP-04, CP-06, ID-08 a ID-10.

**Arquitetura** · Exercitar os componentes reais com `play` e rede MSW. Usar casos unitários para parsing, concorrência e descarte de resposta quando não houver estado visual distinto.

**Casos a validar**

- [ ] Para `ActionForm`, cobrir campos nativos aplicáveis, criação/edição, obrigatório vazio sem request, envio bloqueado contra repetição, valor retido/limpo conforme configuração, sucesso padrão/customizado/suprimido se suportado, falha conhecida/desconhecida e nova tentativa sem perda dos campos.
- [ ] Para `Editor`, cobrir carregando, vazio, lista, seleção, detalhe customizado, criação/edição e lista recarregada, registro inativo, somente leitura, falha de leitura e escrita com recuperação e mudança de seleção/consulta.
- [ ] Para `useResource`, cobrir sem consulta, GET/POST conforme entrada, pendente/sucesso/vazio/falha, reload, troca rápida e resposta obsoleta ignorada. Sessão: obtendo sessão, ativa, expirada/revogada, falha temporária, renovar, sair e limpar telas dependentes.

**Aceite adicional**

- [ ] Testes verificam quantidade de submissões, payload, estados durante envio e resultado após retry. Resposta antiga nunca substitui a mais nova.
- [ ] Os casos de sessão e recuperação só usam dados sintéticos e preservam o contexto de permissões.

**Dependências** · SB-01, SB-02

### SB-08 · Completar agenda, cotação, detalhes e bloqueios

**Objetivo** · Cobrir o fluxo de agenda por componente e preservar as regras visíveis que protegem horários e preços.

**Escopo** · `Booking`, `VisitPanel`, `Blocks` e `Agenda`. UI-04, AG-01 a AG-07, AT-01, AT-02, AT-06 e PC-15.

**Arquitetura** · Cenários pequenos por formulário e painéis, além das jornadas de tela existentes. Mocks tipados de dentista, unidade, preço e disponibilidade, com relógio explícito nos cenários dependentes de data.

**Casos a validar**

- [ ] Para `Booking`, cobrir inicial sem dentista, dentista sem pacientes/ativo, filtro sem/com resultados, seleção por dependência, unidade/procedimento inativo indisponível, particular e convênio, ausência de elegibilidade/tarifa, cotação zero, origem, sem horários, horário disponível e selecionado, cotação desatualizada, conflito, confirmação e remarcação, erro/retry.
- [ ] Para `VisitPanel`, cobrir cada estado com transições permitidas e ausentes por papel/horário, preço/modalidade/origem, histórico vazio, carregando, com autoria e alterações, e erro. Ação permitida atualiza detalhe e histórico. Motivo obrigatório quando exigido pelo contrato.
- [ ] Para `Blocks`, cobrir seleção por dentista, escopo global ou unidade, vazio/ocupado, adição e remoção, intervalo inválido, conflito, somente leitura e dentista restrito à própria agenda.
- [ ] Para `Agenda`, cobrir filtros de data/dentista/unidade/status, permissão e clínica suspensa, lista carregando/vazia/com dados/falha, recarga após reserva ou alteração, datas e fuso representativos.

**Aceite adicional**

- [ ] Sucesso e recusa provam estado posterior da lista/cotação e payload do contexto correto. Ações proibidas não emitem request.
- [ ] Permissões e componentes testados com MSW preservam os contratos HTTP e as jornadas com stack real.

**Dependências** · SB-01, SB-02

### SB-09 · Completar cadastro e ficha de pacientes

**Objetivo** · Cobrir cadastro, consequências de duplicidade e visualização segura da ficha.

**Escopo** · `PatientForm`, `Contacts`, `History`, `Notes` e `Patients`. UI-05, PA-01 a PA-10.

**Arquitetura** · Fixtures tipadas por dentista, papel e concessão. Stories isoladas para cada aba e jornadas preservando a tela existente.

**Casos a validar**

- [ ] Para `PatientForm`, cobrir novo, editar, rascunho e ativo, campos adulto/menor conforme contrato, CPF inválido e duplicado por dentista com atalho para cadastro existente, telefone compartilhado com aviso, convênio e carteirinha manter/remover, inatividade permitida pelo papel, erro/retry e sucesso.
- [ ] Para `Contacts`, cobrir sem/com responsável, principal e legal, cadastrar/editar/inativar, recusa quando deixaria menor sem responsável exigido, campos de contato inválidos e somente leitura.
- [ ] Para `History`, cobrir data inicial, trocar data/fuso, carregando, vazio, com consultas e estados distintos, falha/retry do fluxo aplicável.
- [ ] Para `Notes`, cobrir sem nota, nota própria/de outro, nota e adendo com autoria, concessão presente/ausente/revogada, somente leitura, falha ao salvar e sucesso. Sem autorização a tela não consulta notas.
- [ ] Para `Patients`, cobrir lista com paginação e busca vazia ou com resultado, troca de dentista/papel, sessão revogada ao abrir ficha, CPF mascarado na listagem, abas e alterações refletidas na ficha.

**Aceite adicional**

- [ ] Cada cenário sensível afirma o escopo da chamada ou a ausência de chamada. Nenhum dado real ou nota exibida quando falta permissão.
- [ ] Cadastro, edição e abas têm evidência acessível no navegador e fluxo crítico preservado no Playwright.

**Dependências** · SB-01, SB-02

### SB-10 · Completar clínica, expediente e equipe

**Objetivo** · Cobrir os estados de configuração e operação que habilitam o funcionamento da agenda.

**Escopo** · `UnitHours`, `DentistDetails`, `ClinicSettings`, `Units` e `Dentists`. UI-06 e EQ-01 a EQ-19.

**Arquitetura** · Mocks separados por configuração, unidade e dentista. Jornadas de tela verificam o vínculo entre cadastros e detail, mantendo fuso e autorização.

**Casos a validar**

- [ ] Para `ClinicSettings`, cobrir dados incompletos/completos, fuso e duração/intervalos/margens válidos e limites, carregamento, falha de leitura, salvar/retry e somente leitura.
- [ ] Para `Units`, cobrir lista, vazio, criar/editar/inativar, endereço inválido, código em conflito e limite do plano, erro de leitura/escrita e papéis.
- [ ] Para `UnitHours`, cobrir sem expediente, horário recorrente, fechado, exceção aberta/fechada, editar/remover exceção, datas e horários inválidos e tratamento do mesmo dia, sucesso/refetch e somente leitura.
- [ ] Para `DentistDetails`, cobrir rascunho/ativo/inativo, CRO e UF, dado obrigatório/registro duplicado, especialidade, unidade e sala, expediente por unidade e janela inválida, convite disponível/indisponível/erro, carregamento e somente leitura.
- [ ] Para `Dentists`, cobrir listagem vazia/populada, abrir detalhe, criar/editar, filtros ou bloqueios existentes por papel, atualização na lista.

**Aceite adicional**

- [ ] As mudanças são verificadas pelo detalhe ou lista após recarga e pelo corpo da chamada. Sem opções restritas ou ações de escrita no modo leitura.
- [ ] Casos de agenda e configuração usam datas controladas e os códigos/limites da especificação da 1.0.

**Dependências** · SB-01, SB-02

### SB-11 · Completar catálogo, convênios e tarifas

**Objetivo** · Documentar as diferenças de cadastro, escopo e valor que afetam o catálogo e a cotação.

**Escopo** · `Lines` e `Catalog`. UI-06, EQ-10 a EQ-12 e PC-01 a PC-15.

**Arquitetura** · Mocks tipados e cenários por cadastro relevante. Regras combinatórias de precedência continuam em testes de modelo e contrato HTTP, com exemplos representativos de UI.

**Casos a validar**

- [ ] Para `Lines`, cobrir carregando, sem tarifas, ativa/inativa, preço zero, duração padrão/explícita, procedimento ausente ou inativo, inválido, salvar e recarregar, conflito/erro com retry e visão de leitura.
- [ ] Para `Catalog`, cobrir especialidade, operadora, convênio e procedimento em lista vazia/populada, criar/editar/inativar, vínculos permitidos e inválidos, duração e margem, duplicidade e mensagens de rejeição.
- [ ] Para `Catalog`, cobrir tabela por unidade/dentista geral ou convênio conforme contrato, dependências de campo e seletor correto, ausência de tarifa e edição de valor refletida na tela. Sem duplicar a matriz de precedência da API.

**Aceite adicional**

- [ ] Preço zero, ausência de tarifa, inatividade e falha permanecem distintos. Valores em BRL e duração aparecem com unidade correta.
- [ ] A story comprova seleção, envio no escopo correto, persistência no mock e visibilidade somente para papéis permitidos.

**Dependências** · SB-01, SB-02

### SB-12 · Completar login, MFA, recuperação e convites

**Objetivo** · Garantir fluxos de entrada claros, neutros e testáveis com rede sintética, inclusive no primeiro acesso.

**Escopo** · `Verification`, `Login` e `AccountLink`. UI-02 e ID-01, ID-07, ID-11 a ID-13.

**Arquitetura** · MSW por tipo de desafio ou link. Fake TOTP e relógio/token sintético, testes de identidade real permanecem no contrato HTTP e nas jornadas Playwright.

**Casos a validar**

- [ ] Para `Verification`, cobrir primeiro cadastro com chave, com/sem URI, autenticador já ativo, código vazio/incorreto/expirado e uso de recuperação conforme contrato, envio, sucesso, códigos de recuperação quando inscreve, voltar e retry.
- [ ] Para `Login`, cobrir inicial, senha mascarada, credenciais vazias/inválidas, retorno neutro, recepção sem MFA, desafio MFA e conclusão, falha de rede e reenvio/direcionamento. Evitar mensagem que revele existência do usuário.
- [ ] Para `AccountLink`, cobrir recuperação com e-mails conhecido/desconhecido e mesma resposta, convite e redefinição com link válido/ausente/expirado ou usado, senhas incompatíveis, erro e correção, limpeza de token da URL após sucesso quando prevista.

**Aceite adicional**

- [ ] Ação Verificar funciona manualmente no exemplo de sucesso e recebe um caso de falha intencional separado e afirmado.
- [ ] Cenários afirmam visibilidade e não vazam token, chave real, sessão ou endereço fora de `example.test`.

**Dependências** · SB-01, SB-02

### SB-13 · Completar acessos da clínica e assinatura simulada

**Objetivo** · Documentar quem vê e executa ações administrativas e todos os retornos úteis da assinatura.

**Escopo** · `UserActions`, `Access` e `Subscription`. UI-07, ID-02 a ID-06 e CM-02.

**Arquitetura** · Fixtures por papel/estado, convite e assinatura no MSW. Atualizar fixture e verificar interface após ação, sem checkout.

**Casos a validar**

- [ ] Para `UserActions`, cobrir ativo, inativo, convite pendente, reenviar com sucesso/falha, desativar/reativar, conceder/revogar notas, papéis elegíveis, confirmação somente quando houver interface, atraso e retry.
- [ ] Para `Access`, cobrir lista vazia/carregando/populada/erro, convite válido, duplicado ou limite, papéis permitidos, associação com dentista quando prevista, ausência de autorização/consulta conforme rota e estado da clínica.
- [ ] Para `Subscription`, cobrir permitido/bloqueado pelo contexto, carregando, falha, ativa/carência/suspensa e regularização visual, limites de plano e dias em atraso quando existem.

**Aceite adicional**

- [ ] Reenviar convite funciona no catálogo com mock correspondente. Permissões e bloqueios validam que nenhum request é feito indevidamente.
- [ ] Assinatura mostra estados e limites sem iniciar checkout ou comunicar provedor externo.

**Dependências** · SB-01, SB-02

### SB-14 · Completar site comercial, painel e notificações

**Objetivo** · Validar estados de descoberta do produto e de acompanhamento diário da clínica.

**Escopo** · `PlanList`, `Commercial`, `Notifications` e `Overview`. UI-01, UI-03, CM-01, CM-04 e AT-03 a AT-05.

**Arquitetura** · Composições reais da landing e do painel com API simulada, fuso controlado e viewport por risco. Exemplos básicos e falhas simuladas em entradas distintas.

**Casos a validar**

- [ ] Para `PlanList`, cobrir carregando, vazia, disponível, erro com retry, plano com limites diferentes e indicação de preço. `Commercial`: interesse inicial/válido/inválido, envio bloqueado, sucesso com protocolo sem alertas duplicados, falha/reenvio, navegação pública e ausência de checkout.
- [ ] Para `Notifications`, cobrir carregando, vazia, eventos relevantes não lidos e lidos, marcar leitura e recarregar, falha ao carregar ou marcar e recuperação, aviso idempotente, data e mensagem desconhecida suportada.
- [ ] Para `Overview`, cobrir agenda com e sem consultas, métricas zero/populadas, checklist completo/parcial/oculto pelo papel, ações dependentes de setup, avisos de carência/suspensão e erro/recuperação na composição do painel.

**Aceite adicional**

- [ ] Mock de marcação de leitura altera a notificação e deixa feedback claro. Lista comercial e tela pública preservam ausência de checkout.
- [ ] As telas têm exemplos estáveis para revisão visual e pelo menos um fluxo integrado com teclado e papéis pertinentes.

**Dependências** · SB-01, SB-02

### SB-15 · Completar privacidade e operação da plataforma

**Objetivo** · Provar transições do protocolo e limites de acesso e operação no catálogo, sem dados reais.

**Escopo** · `ProtocolActions`, `Governance` e `Operations`. UI-07, GV-01 a GV-11, CM-03 e CM-05 a CM-07.

**Arquitetura** · Fixtures MSW por protocolo, concessão e papel. Testes Playwright e HTTP preservam o isolamento real. Simular download local produzido pela interface e relógio onde expiração fizer diferença.

**Casos a validar**

- [ ] Para `ProtocolActions`, cobrir aberto, identidade não conferida e validada, tipos elegíveis e não elegíveis, preparar, baixar uma única vez, expiração/erro, tentar novamente quando permitido, concluir e exibir resolução, somente leitura conforme regra da clínica.
- [ ] Para `Governance`, cobrir estados de lista, busca de titular sem/com resultado e seleção, abertura inválida/válida, auditoria vazia/com registros/falha, suporte concedido/expirado/revogado, vínculo com papel e status da clínica.
- [ ] Para `Operations`, cobrir lista e interesse vazio/populado/falha, provisionamento válido/inválido e conflito, simulação ativa/carência/suspensa e regularização, seleção de clínica, diagnóstico concedido/ausente/expirado/revogado e tentativa em outra clínica.

**Aceite adicional**

- [ ] Preparar exportação funciona isoladamente com mock. Teste afirma arquivo/escopo e bloqueio de segundo uso quando aplicável.
- [ ] Diagnóstico e auditoria exibem apenas dados permitidos e ações não autorizadas não enviam mutação.

**Dependências** · SB-01, SB-02

### SB-16 · Fechar o inventário e tornar a validação completa obrigatória

**Objetivo** · Entregar um catálogo confiável e reproduzível, com proteção contínua de cobertura por cenário.

**Escopo** · Consolidar todos os casos aprovados, fluxo local, CI, artefatos e instruções para pessoas e agentes.

**Arquitetura** · Integrar o manifesto, Vitest Browser/axe e a verificação do build estático ao check agregado de frontend. Preservar CI seletivo, thresholds e Storybook separado do Compose. Publicar sumário e diagnóstico quando houver falha.

**Casos a validar**

- [ ] Rodar auditoria do inventário completo e reconciliar casos aprovados com IDs existentes, asserções/saídas, erros esperados e justificativas de inaplicabilidade. Downloads, permissões, contratos e rotas continuam nas camadas adequadas.
- [ ] Rodar presença (`storybook:check`), componentes, cobertura, build estático e navegação por índice em Chromium durante o PR. Preservar Playwright com stack real. Repetir a verificação do catálogo em contexto limpo para evidenciar estabilidade e isolamento.
- [ ] Demonstrar falha em PR de teste ou fixture para caso obrigatório ausente, story que não abre, ação com mock ausente e acessibilidade. Registrar tempos, contagens e exemplos de diagnóstico. Não introduzir merges com casos obrigatórios pendentes.

**Aceite adicional**

- [ ] Todos os casos aprovados executados ou justificados como inaplicáveis, nenhum erro técnico inesperado, axe e gates de 95% verdes.
- [ ] Um agente consegue rodar comandos locais a partir do README e identificar story, ação, causa e captura diretamente pelo relatório do CI.

**Dependências** · SB-01, SB-02, SB-03, SB-04, SB-05, SB-06, SB-07, SB-08, SB-09, SB-10, SB-11, SB-12, SB-13, SB-14, SB-15
