# Frontend Modo Clínica

O frontend Next.js usa o proxy na mesma origem para consumir a API C#. O Compose configura a URL interna do backend. Fora do Compose, a variável de servidor `INTERNAL_API_URL` usa `http://localhost:8080` como padrão.

Execute `npm ci` e `npm run dev` nesta pasta para trabalhar no layout. A [execução e a regressão local](../docs/aceite-local-modoclinica-1.0.md) descrevem as dependências e os dados sintéticos. As telas de cada domínio estão em `src/modules`, os componentes visuais em `src/design-system`, o cliente HTTP, os formulários e os utilitários em `src/shared` e os estilos básicos em `src/app/globals.css`. A organização e as regras de dependência, verificadas pelo `npm run lint`, estão no [plano do frontend](../docs/plano-frontend-modoclinica.md#estrutura-alvo).

## Componentes e testes

Os componentes de `src/design-system` se dividem em átomos, moléculas, organismos e templates, e as telas os importam de `@/design-system`. Os estilos deles ficam em `src/design-system/tokens/components.css`, e todas as cores e sombras vêm dos tokens de `tokens.css`. A story `Catálogo/Matriz` reúne todos os componentes para revisão visual.

O Storybook documenta os componentes nos temas claro e escuro, nas três densidades e nas larguras de 360, 768 e 1440 px. As stories ficam ao lado do componente, em arquivos `*.stories.tsx`, e simulam a API com o MSW. Rode o Storybook separadamente do produto, pelo npm, fora do Docker Compose.

No menu do Storybook, **Componentes de domínio** abre os controles e formulários de cada módulo isoladamente. Em **Módulos** ficam as telas completas e as jornadas de teste. Use **Catálogo → Matriz** para comparar o design system entre temas e larguras.

| Comando | O que faz |
|---|---|
| `npm run storybook` | Abre o catálogo em `http://localhost:6006`. |
| `npm run storybook:check` | Confere se os componentes públicos do design system, domínios (`ui/`) e formulários compartilhados aparecem em stories. |
| `npm run build-storybook` | Gera o catálogo estático em `storybook-static/`. |
| `npm run test:unit` | Roda os testes de `unit-tests/` no Vitest, em Node. |
| `npm run test:components` | Roda as stories como testes no Chromium, incluindo a verificação de acessibilidade do axe. |
| `npm run test:coverage` | Roda os dois projetos com cobertura V8. Exige 95% nas quatro métricas globalmente, por módulo e no design system, e 95% nas linhas e ramificações alteradas desde a base do PR. |

Antes de `test:components` e `test:coverage`, instale o Chromium com `npx playwright install chromium`. Se a porta do Vitest estiver indisponível, defina `VITEST_BROWSER_PORT` com uma porta livre. Consulte o [plano do frontend](../docs/plano-frontend-modoclinica.md#cobertura-mínima-de-95) para o escopo medido.

O CI aceita stories individuais ou agrupadas. Use `meta.story(...)` com um `component` nos metadados, ou renderize o componente no exemplo. O comando aponta o arquivo e a exportação ausente. As verificações de interação e acessibilidade continuam rodando no Chromium.

### Contrato da API

Com a API C# local em execução, use `npm run openapi:update` para sincronizar o
snapshot e gerar os tipos. Passe a URL por argumento quando a porta for diferente.
`npm run openapi:check` compara os tipos com o snapshot. A suíte HTTP compara o
snapshot com o documento publicado pelo backend e ignora o endereço temporário
da instância que o publicou.
