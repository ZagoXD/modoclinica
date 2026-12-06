# Modo Clínica — plano do frontend: estrutura, design system e Storybook

**Status da entrega:** FE-01 a FE-14 concluídas. As verificações ficam nas [evidências de qualidade da 1.0](evidencias-testes-modoclinica-1.0.md#reestruturação-do-frontend).

A ampliação da cobertura por estado e ação está no [backlog de cenários do Storybook](backlog-storybook-modoclinica.md). A proposta está em revisão e preserva os gates atuais.

Este plano reorganiza o frontend Next.js por módulos de domínio, aplica a [direção visual Clareza](../design-system/design-system.html) e a [marca](../design-system/marca.html), e introduz o Storybook como catálogo vivo e camada de teste de componentes. As telas da 1.0 já estão entregues e aceitas ([backlog](backlog-modoclinica-1.0.md)). Por isso, o trabalho preserva comportamento: cada tarefa mantém as URLs, as permissões, a segurança local e as suítes existentes, e só muda estrutura e aparência.

## Ponto de partida

- Telas em `frontend/src/components/modo/`, nove arquivos com cerca de 4.000 linhas. `agenda.tsx`, `administration.tsx` e `patients.tsx` passam de 580 linhas e misturam tipos, rótulos, chamadas à API, formulários e layout.
- `common.tsx` reúne busca de dados (`useResource`), componentes visuais (`Card`, `Wait`, `Fault`, `Items`), gerador de formulário (`field`, `ActionForm`) e leitura de `FormData`.
- Tipos duplicados com formatos diferentes, como `Patient` em `agenda.tsx` e em `patients.tsx`, e rótulos de status, papel e notificação espalhados.
- O painel é uma única rota `app/[area]` e um único componente de cliente (`Portal`) que alterna as telas.
- Estilo em `app/globals.css`, com 77 linhas, fonte do sistema e sem tema escuro.
- Testes do frontend: `test:unit` (Node test runner) para o cliente e o proxy, Playwright para as jornadas UI-01 a UI-07 em 360, 768 e 1440 px. Não há teste de componente.

## Estrutura alvo

```
frontend/
  .storybook/                 configuração, viewports, temas e mocks da API
  src/
    proxy.ts                  inalterado (CSP e cabeçalhos)
    app/
      api/v1/[...path]/       inalterado (proxy de mesma origem)
      (site)/                 início, termos, privacidade
      (acesso)/               login, convite, recuperar e redefinir senha
      (painel)/
        layout.tsx            AppShell, sessão e papel
        painel/ agenda/ cadastros/ equipe/ catalogo/
        configuracoes/ acessos/ governanca/ operacao/
    design-system/
      tokens/                 theme.css, tokens.css, base.css, fonte
      atoms/                  Button, Input, Select, Checkbox, Badge, Icon, Spinner
      molecules/              Field, SearchBox, Tabs, Alert, Skeleton, EmptyState
      organisms/              Section, DataTable, Dialog, PageHeader, AppShell
      templates/              PageLayout, FormLayout
    modules/
      <modulo>/
        index.ts              API pública do módulo
        api/                  chamadas e hooks do domínio
        model/                tipos, rótulos, validação, regras puras, fixtures sintéticas
        ui/                   componentes do domínio, com stories
        screens/              telas montadas pelo app/
    shared/
      api/                    cliente HTTP, ApiError, useResource, tipos do OpenAPI
      auth/                   sessão, papel e permissões de interface
      forms/                  ActionForm, Editor, leitura de FormData
      lib/                    datas, fuso, moeda
```

### Módulos e origem do código atual

| Módulo | Origem | Backlog | Wireframe |
|---|---|---|---|
| `comercial` | `public.tsx` (`Commercial`, `PublicShell`) | OD1-12 | W01 |
| `autenticacao` | `public.tsx` (`Login`, `AccountLink`) | OD1-06 a OD1-08 | W02 |
| `painel` | `portal.tsx` (`Overview`, notificações) | OD1-21 | W03 |
| `agenda` | `agenda.tsx` | OD1-18 a OD1-20 | W04 |
| `pacientes` | `patients.tsx` | OD1-16 | W05 |
| `clinica` | `configuration.tsx` (`ClinicSettings`, `Units`) | OD1-13 | W06, W07 |
| `equipe` | `configuration.tsx` (`Dentists`) | OD1-14 | W06 |
| `catalogo` | `catalog.tsx` (procedimentos, convênios, tabelas de preço) | OD1-15, OD1-17 | W06 |
| `acessos` | `administration.tsx` (`Access`, `Subscription`) | OD1-09, OD1-10 | W07 |
| `privacidade` | `administration.tsx` (`Governance`) | OD1-22 | W07 |
| `operacao` | `administration.tsx` (`Operations`) | OD1-10, OD1-12 | W07 |
| `anamnese`, `odontograma` | Reservados. Entram com o prontuário, previsto para depois da 1.0 na [especificação](especificacao-modoclinica-1.0.md). | — | — |

### Regras de dependência

1. O `design-system/` segue o Atomic Design: um átomo não importa outro nível; uma molécula usa átomos; um organismo usa moléculas e átomos; um template organiza organismos na página. O `design-system/` não importa `modules/`, `shared/api` nem `shared/auth`, e não usa vocabulário de domínio.
2. Um módulo importa outro somente pelo `index.ts`. Os módulos de base são `pacientes`, `catalogo`, `clinica` e `equipe`. `agenda` e os futuros `anamnese` e `odontograma` podem usar a base, e a base não depende deles. Módulos do mesmo nível não se importam.
3. Telas que reúnem vários domínios, como a ficha do paciente com abas, são compostas em `app/`.
4. Somente `shared/api` chama `fetch`. Os demais usam o cliente, que mantém mesma origem, `credentials: "same-origin"`, `cache: "no-store"` e o cabeçalho `X-Odonto-Request` nas escritas.
5. As regras são verificadas no `npm run lint` com `eslint-plugin-boundaries` e `no-restricted-syntax`. Um import proibido falha o CI.

## Invariantes de segurança

Estas condições valem para todas as tarefas. Alterar uma delas exige issue própria e revisão de segurança, fora deste plano. As referências estão na [matriz de segurança local](../../backend-dotnet/SEGURANCA-LOCAL.md) e no [ASVS](../asvs-5-modoclinica.md).

| Invariante | Controle | Como se preserva |
|---|---|---|
| `src/proxy.ts` e `app/api/v1/[...path]/route.ts` mantêm local e comportamento | V3.4.2–V3.4.6, V4.1.1 | Fora do escopo das tarefas. `unit-tests/api-proxy.test.mjs` e a asserção de CSP do Playwright continuam passando. |
| CSP sem relaxamento: nonce, `font-src 'self'`, `connect-src 'self'`, sem CDN, sem script de terceiros | V3.4.x | Manrope servida pelo próprio app com `next/font/local`. Nenhuma fonte, ícone ou script externo. |
| Nada de sessão, token ou dado em `localStorage` e `sessionStorage` | V3.3.2, V3.3.4, V7.2.x | O tema segue `prefers-color-scheme`. A escolha manual, se existir, usa cookie não sensível. A asserção `localStorage.length === 0` continua no Playwright. |
| Conteúdo renderizado como texto | V1.2.1 | Lint proíbe `dangerouslySetInnerHTML` fora de exceções versionadas. |
| Autorização decidida no servidor | V8.2.x | Ocultar botões é conveniência. Os testes de perfil (UI-05) e a mensagem de acesso restrito continuam valendo. |
| Storybook e mocks nunca chegam à aplicação | V13, V15 | Storybook roda à parte e não entra no build do Next. O service worker do MSW fica em `.storybook/public`, não em `public/`. `storybook-static/` fica no `.gitignore` e no `.dockerignore`. |
| Dependências auditadas | V15 | Versões exatas no `package.json`, `npm audit --audit-level=high` verde e lockfile versionado. |
| Dados sintéticos | LGPD-03, LGPD-05, LGPD-07 | Fixtures e stories usam apenas dados fictícios em `*.example.test`. CPF de exemplo mascarado como no produto. |
| Respostas privadas sem cache | V14.2.x | O cliente mantém `cache: "no-store"`; o proxy mantém `Cache-Control: no-store`. |

## Critérios de teste preservados

- Toda tarefa executa e registra `npm run lint`, `npm run test:unit`, o build Docker do frontend e a jornada de navegador com `python backend-dotnet/tests/run_stack.py browser`, além do check **CI required**.
- As jornadas UI-01 a UI-07, os perfis de recepção e dentista e as larguras de 360, 768 e 1440 px continuam obrigatórias. Nenhuma asserção é removida e a quantidade de testes não diminui.
- Mudança de seletor só em FE-01, com justificativa no PR: o código não muda e o resultado precisa ser o mesmo antes e depois.
- A nova camada de componentes entra no job de navegador e no **CI required** pela seleção de frontend que já existe.
- Cobertura mínima de 95% no frontend, conforme a seção seguinte.
- Cada PR visual inclui capturas em desktop e celular, conforme o [backlog](backlog-modoclinica-1.0.md#organização-das-entregas), e segue o [modelo de PR](../pull_request_template.md).

## Cobertura mínima de 95%

Na linha de base anterior à refatoração, só os testes unitários geravam cobertura, sem gate. A medição de referência com `node --test --experimental-test-coverage` registrava 95,95% das linhas no proxy (`route.ts`) e 55,19% no cliente (`modo-api.ts`). As telas eram exercitadas pelo Playwright.

| Regra | Meta |
|---|---|
| Cobertura acumulada do código sob o gate | Pelo menos 95% de linhas, ramificações, funções e instruções no total, em cada módulo de produto e no design system |
| Linhas e ramificações novas ou alteradas no PR | Pelo menos 95% |
| Código sob o gate | `src/proxy.ts`, `src/app/api/`, `shared/`, `design-system/` e, em cada módulo, `api/`, `model/`, `ui/` e `screens/` |
| Fora da medição, com justificativa versionada | Stories, fixtures sintéticas, tipos gerados do OpenAPI, arquivos só de tipos e os `page.tsx`/`layout.tsx` que apenas montam telas; as jornadas Playwright verificam esses arquivos |

- **Medição única.** Os testes de unidade e os de componente rodam no Vitest com cobertura V8, em dois projetos: `unit`, em Node, e `storybook`, no Chromium. Um relatório combinado alimenta o gate. Os testes atuais de `unit-tests/` migram para o Vitest com os mesmos IDs, nomes e asserções, e a quantidade de casos não diminui.
- **Onde cada camada se cobre.** Regras de `model/`, `shared/` e do proxy em `unit`. Átomos, moléculas, organismos, `ui/` e `screens/` pelas stories, com interações e a API simulada pelo MSW, em `storybook`. As jornadas Playwright continuam como verificação integrada, sem entrar na conta.
- **Encerramento da transição.** O gate começou em FE-05. As entregas de tela passaram a incluir seus módulos na medição até eliminar a lista de exclusão temporária. O CI aplica a cobertura global, os limites por área e a cobertura do diff de linhas e ramificações.
- **CI.** O gate roda no job `Browser acceptance`, que já integra o **CI required** para mudanças no frontend. Os relatórios ficam como artefato do CI, como os da API.

## Tarefas

| Tarefa | Entrega | Depende de | PR entregue |
|---|---|---|---|
| FE-01 | Seletores acessíveis e linha de base | — | [#75](https://github.com/ZagoXD/modoclinica/pull/75) |
| FE-02 | Node 24 LTS no build e no CI | — | [#76](https://github.com/ZagoXD/modoclinica/pull/76) |
| FE-03 | Nova estrutura de pastas e regras de fronteira | FE-01 | [#77](https://github.com/ZagoXD/modoclinica/pull/77) |
| FE-04 | Tokens, tipografia e temas | FE-03 | [#78](https://github.com/ZagoXD/modoclinica/pull/78) |
| FE-05 | Storybook e testes de componente | FE-02, FE-03 | [#79](https://github.com/ZagoXD/modoclinica/pull/79) |
| FE-06 | Componentes do design system | FE-04, FE-05 | [#80](https://github.com/ZagoXD/modoclinica/pull/80) |
| FE-07 | Estrutura do painel e rotas por área | FE-06 | [#82](https://github.com/ZagoXD/modoclinica/pull/82) |
| FE-08 | Tipos do cliente gerados do OpenAPI | FE-03 | [#83](https://github.com/ZagoXD/modoclinica/pull/83) |
| FE-09 | Painel e notificações (W03) | FE-07, FE-08 | [#84](https://github.com/ZagoXD/modoclinica/pull/84) |
| FE-10 | Agenda (W04) | FE-07, FE-08 | [#87](https://github.com/ZagoXD/modoclinica/pull/87) |
| FE-11 | Pacientes (W05) | FE-07, FE-08 | [#86](https://github.com/ZagoXD/modoclinica/pull/86) |
| FE-12 | Clínica, equipe e catálogo (W06) | FE-07, FE-08 | [#88](https://github.com/ZagoXD/modoclinica/pull/88) |
| FE-13 | Acessos, privacidade e operação (W07) | FE-07, FE-08 | [#89](https://github.com/ZagoXD/modoclinica/pull/89) |
| FE-14 | Site e acesso (W01, W02) | FE-06, FE-08 | [#85](https://github.com/ZagoXD/modoclinica/pull/85) |

FE-01 e FE-02 podem correr em paralelo. Depois de FE-07 e FE-08, as tarefas de tela são independentes entre si.

### FE-01 — Seletores acessíveis e linha de base

- **Branch** `test/fe-01-seletores-acessiveis`.
- **Objetivo.** Desacoplar as jornadas da estrutura do HTML antes de mexer no layout.
- **Escopo.** Hoje há seletores estruturais em `pilot.spec.ts`: `.records li span` e `heading.locator("..")`/`button.locator("..")`. Substituir por papéis e nomes acessíveis (`getByRole("region", { name })`, `getByRole("form", { name })`, `getByRole("listitem")`). O código ganha apenas os atributos que dão nome a essas regiões (`aria-labelledby` nas seções e `aria-label` nos formulários), o que também melhora o leitor de tela. Registrar capturas de W01 a W07 nas três larguras como referência visual.
- **Critérios de aceite.** Mesmas asserções e mesma quantidade de testes. A suíte passa antes e depois. Nenhum seletor por classe ou por posição no DOM.

### FE-02 — Node 24 LTS no build e no CI

- **Branch** `chore/fe-02-node-24`.
- **Objetivo.** Sair do Node 20, fora de suporte, e atender ao requisito das ferramentas do Storybook e do Vitest.
- **Escopo.** `frontend/Dockerfile` com `node:24-alpine` e o job `Formatting and lint` com Node 24, igualando o job de navegador.
- **Critérios de aceite.** Build Docker, lint, `test:unit` e jornada de navegador passam. Nenhuma mudança de dependência de produção.

### FE-03 — Nova estrutura de pastas e regras de fronteira

- **Branch** `chore/fe-03-estrutura-modulos`.
- **Objetivo.** Mover o código para a estrutura alvo sem alterar comportamento nem aparência.
- **Escopo.**
  - Mover cada arquivo de `components/modo/` para `modules/<modulo>/screens/`.
  - Dividir `common.tsx` entre `shared/api`, `shared/forms` e `design-system/organisms`.
  - Mover `lib/modo-api.ts` para `shared/api` e `shared/lib`, ajustando os imports de `unit-tests/modo-api.test.mjs`.
  - Unificar os tipos e rótulos duplicados no `model/` de cada módulo.
  - Configurar `eslint-plugin-boundaries`, a proibição de `fetch` fora de `shared/api` e a de `dangerouslySetInnerHTML`.
  - Atualizar os caminhos citados no [aceite local](aceite-local-modoclinica-1.0.md) e no README do frontend.
  - A divisão interna das telas grandes fica para FE-09 a FE-14.
- **Critérios de aceite.** Diff só de movimentação e imports, sem mudança de JSX renderizado. Lint com as novas regras sem exceções não justificadas. Todas as suítes passam.

### FE-04 — Tokens, tipografia e temas

- **Branch** `feature/fe-04-tokens-tema`.
- **Objetivo.** Aplicar a base visual Clareza ao app inteiro.
- **Escopo.**
  - `design-system/tokens/tokens.css` com cor, tipo, raio, densidade e movimento do [design system](../design-system/design-system.html), para os temas claro e escuro, e `base.css` com os estilos de elementos nativos.
  - Manrope local com algarismos tabulares e `prefers-reduced-motion`.
  - O tema segue o sistema operacional. A troca manual, se entrar, usa cookie não sensível.
  - `globals.css` passa a importar os tokens.
- **Critérios de aceite.** Contraste AA nos dois temas, medido nos pares de texto. A CSP continua igual e a asserção de armazenamento vazio passa. Sem rolagem horizontal a 360 px. Capturas claro e escuro.

### FE-05 — Storybook e testes de componente

- **Branch** `chore/fe-05-storybook`.
- **Objetivo.** Catálogo de componentes e camada de teste de componente prevista no [plano de qualidade](../plano-testes-modoclinica.md#como-escolher-e-combinar-os-casos).
- **Escopo.**
  - Storybook com `@storybook/nextjs-vite` e os addons de documentação, acessibilidade (axe) e Vitest.
  - Viewports de 360, 768 e 1440 px. Tema e densidade na barra de ferramentas.
  - MSW com o worker em `.storybook/public`.
  - Scripts `storybook`, `build-storybook` e `test:components`. O `test:components` entra no job `Browser acceptance`, depois da instalação do Chromium.
  - Família de IDs `CP-` no [inventário de testes](inventario-testes-modoclinica.md) para os casos de componente.
  - Vitest com os projetos `unit` e `storybook`, migração de `unit-tests/` com os mesmos casos, cobertura V8 combinada e gate de 95% com a lista de exclusão temporária.
  - Testes para levar o cliente `shared/api` e o proxy a 95% em todas as métricas.
  - Se a versão estável do Storybook não suportar o Next 16.5, registrar a limitação e usar `@storybook/react-vite` para `design-system/` e `modules/*/ui`, que não dependem do Next.
- **Critérios de aceite.**
  - Violação de acessibilidade falha o teste.
  - Cobertura abaixo de 95% no código sob o gate, ou nas linhas alteradas, falha o CI.
  - A migração de `unit-tests/` preserva IDs, nomes, asserções e a quantidade de casos.
  - `npm audit --audit-level=high` verde.
  - O build do Next e a imagem Docker não incluem Storybook, MSW nem stories.
  - Tempo adicional do CI registrado no PR.

### FE-06 — Componentes do design system

- **Branch** `feature/fe-06-componentes`.
- **Objetivo.** Concluir o escopo visual da OD1-11 com a direção Clareza.
- **Escopo.**
  - **Átomos:** Button, IconButton, Input, Textarea, Select, Checkbox, Radio, Badge de status com ponto e palavra, Spinner.
  - **Moléculas:** Field com rótulo, ajuda e erro ligados por `aria-describedby`, Alert, Skeleton, EmptyState, Tabs.
  - **Organismos:** Section com título nomeado, DataTable com cabeçalho fixo e estados, Dialog nativo com foco preso e devolvido, PageHeader.
  - **Templates:** PageLayout e FormLayout.
  - **Integração:** `Card`, `Wait`, `Fault`, `Items` e `ActionForm` passam a usar esses componentes, mantendo papéis e nomes.
- **Critérios de aceite.**
  - Os critérios da OD1-11 aplicados por componente.
  - Cada componente tem stories de carregamento, envio, sucesso, vazio, erro, desabilitado e texto longo, nas três larguras e nos dois temas.
  - Teclado e foco verificados em teste de interação.
  - `design-system/` com pelo menos 95% em todas as métricas.
  - Jornadas existentes passam.

### FE-07 — Estrutura do painel e rotas por área

- **Branch** `feature/fe-07-shell-rotas`.
- **Objetivo.** Trocar a rota única `[area]` por segmentos do App Router com layout compartilhado.
- **Escopo.**
  - Grupos `(site)`, `(acesso)` e `(painel)`, com as mesmas URLs.
  - `(painel)/layout.tsx` com AppShell: barra lateral ameixa e menu de celular aberto por botão, conforme W03.
  - Leitura de sessão e papel centralizada em `shared/auth`.
  - `loading` e `error` por rota.
- **Critérios de aceite.**
  - Visitante em cada uma das nove áreas é levado ao login (UI-02).
  - Área de outro perfil mostra o alerta de acesso restrito (UI-05).
  - Navegação `Painel` com `aria-current` e `h1` por página.
  - Recuperação após falha temporária da sessão (UI-03).
  - Menu de celular operável por teclado, com foco devolvido ao fechar.

### FE-08 — Tipos do cliente gerados do OpenAPI

- **Branch** `chore/fe-08-tipos-openapi`.
- **Objetivo.** Fazer o contrato C# quebrar o build do frontend quando mudar de forma incompatível.
- **Escopo.**
  - Snapshot versionado do OpenAPI em `shared/api/` e tipos gerados com `openapi-typescript`, que gera só tipos e não acrescenta código ao app.
  - Script de atualização.
  - Verificação, no CI, de que o snapshot corresponde ao contrato publicado pela API.
  - Os tipos escritos à mão em `shared/api` e nos `model/` passam a derivar dos gerados.
- **Critérios de aceite.**
  - Divergência entre snapshot e API falha o CI.
  - `npx tsc --noEmit` sem erros.
  - CT-01 continua verde no contrato HTTP e no `test:unit`.
  - A mudança cruza o contrato C#/Next.js, então executa as suítes HTTP e de navegador.

### FE-09 a FE-14 — Telas por módulo

Cada tarefa divide os arquivos grandes do módulo em `api/`, `model/`, `ui/` e `screens/`, aplica os componentes de FE-06 e cria stories para `ui/` e para a tela principal com a API simulada.

| Tarefa | Branch | Módulos | Backlog | Jornadas e regras que precisam continuar verdes |
|---|---|---|---|---|
| FE-09 | `feature/fe-09-painel` | `painel` | OD1-21 | UI-03, AT-03 a AT-05; banner de carência e suspensão |
| FE-10 | `feature/fe-10-agenda` | `agenda` | OD1-18 a OD1-20 | UI-04, CL-07; preço e origem exibidos; agenda restrita do dentista |
| FE-11 | `feature/fe-11-pacientes` | `pacientes` | OD1-16 | UI-05, CL-02 a CL-04; CPF mascarado; notas só com concessão |
| FE-12 | `feature/fe-12-clinica-equipe-catalogo` | `clinica`, `equipe`, `catalogo` | OD1-13 a OD1-15, OD1-17 | UI-06, CL-01, CL-04 a CL-06 |
| FE-13 | `feature/fe-13-acessos-privacidade-operacao` | `acessos`, `privacidade`, `operacao` | OD1-09, OD1-10, OD1-22 | UI-07; MFA administrativo; exportação de uso único; checkout indisponível |
| FE-14 | `feature/fe-14-site-acesso` | `comercial`, `autenticacao` | OD1-06 a OD1-08, OD1-12 | UI-01, UI-02; mensagens de erro neutras; links de uso único |

**Critérios de aceite comuns.**
- Comportamento idêntico, verificado pelas jornadas listadas.
- Regras puras de interface em `model/` com teste em `test:unit`.
- Componentes de `ui/` com entrada própria em **Componentes de domínio** no Storybook e verificação de acessibilidade. As stories de **Módulos** continuam cobrindo as telas completas.
- Arquivos de tela com menos de 300 linhas.
- O módulo sai da lista de exclusão e fica com pelo menos 95% em todas as métricas.
- Capturas em desktop e celular, nos temas claro e escuro.

## Fora deste plano

- **Anamnese, odontograma e prontuário:** a estrutura reserva os módulos, e a especificação e o backlog dessas funcionalidades vêm depois da 1.0.
- **Comparação visual automatizada** com serviço externo: avaliar depois que o visual estabilizar.
- **Página de marca dentro do app:** a documentação do Storybook e as páginas em `docs/design-system/` cobrem o uso pela equipe.
- **Monorepo:** só quando houver um segundo app, como um portal do paciente ou um app de celular.
- Hospedagem e homologação seguem nos itens PRD do [aceite local](aceite-local-modoclinica-1.0.md#pendências-para-hospedagem-e-uso-de-dados-reais).
