# Frontend Modo Clínica

O frontend Next.js usa o proxy na mesma origem para consumir a API C#. O Compose configura a URL interna do backend. Fora do Compose, a variável de servidor `INTERNAL_API_URL` usa `http://localhost:8080` como padrão.

Execute `npm ci` e `npm run dev` nesta pasta para trabalhar no layout. A [execução e a regressão local](../docs/aceite-local-modoclinica-1.0.md) descrevem as dependências e os dados sintéticos. As telas de cada domínio estão em `src/modules`, os componentes visuais em `src/design-system`, o cliente HTTP, os formulários e os utilitários em `src/shared` e os estilos básicos em `src/app/globals.css`. A organização e as regras de dependência, verificadas pelo `npm run lint`, estão no [plano do frontend](../docs/plano-frontend-modoclinica.md#estrutura-alvo).

## Componentes e testes

Os componentes de `src/design-system` se dividem em átomos, moléculas, organismos e templates, e as telas os importam de `@/design-system`. Os estilos deles ficam em `src/design-system/tokens/components.css`, e todas as cores e sombras vêm dos tokens de `tokens.css`. A story `Catálogo/Matriz` reúne todos os componentes para revisão visual.

O Storybook documenta os componentes nos temas claro e escuro, nas três densidades e nas larguras de 360, 768 e 1440 px. As stories ficam ao lado do componente, em arquivos `*.stories.tsx`, e simulam a API com o MSW. Nada disso entra no build do Next nem na imagem Docker.

| Comando | O que faz |
|---|---|
| `npm run storybook` | Abre o catálogo em `http://localhost:6006`. |
| `npm run test:unit` | Roda os testes de `unit-tests/` no Vitest, em Node. |
| `npm run test:components` | Roda as stories como testes no Chromium, incluindo a verificação de acessibilidade do axe. |
| `npm run test:coverage` | Roda os dois projetos com cobertura V8 combinada e exige 95% no código sob o gate e nas linhas alteradas desde `origin/main`. |

Antes de `test:components` e `test:coverage`, instale o Chromium com `npx playwright install chromium`. O gate de cobertura e a lista de exclusão temporária estão em `vitest.config.mts`, e as regras estão no [plano do frontend](../docs/plano-frontend-modoclinica.md#cobertura-mínima-de-95).
### Contrato da API

Com a API C# local em execução, use `npm run openapi:update` para sincronizar o
snapshot e gerar os tipos. Passe a URL por argumento quando a porta for diferente.
`npm run openapi:check` compara os tipos com o snapshot. A suíte HTTP compara o
snapshot com o documento publicado pelo backend e ignora o endereço temporário
da instância que o publicou.
