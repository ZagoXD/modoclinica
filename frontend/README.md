# Frontend Modo Clínica

O frontend Next.js usa o proxy na mesma origem para consumir a API C#. A configuração `INTERNAL_API_URL` aceita as origens `http://localhost:8080` (padrão local), `http://api:8080` (Compose) e `https://api:8443` (AWS). As requisições do navegador usam somente o proxy de mesma origem. O proxy recusa outra origem interna ou uma configuração com credenciais, caminho ou query antes de enviar dados.

Execute `npm ci` e `npm run dev` nesta pasta para trabalhar no layout. A [execução e a regressão local](../docs/1.0/aceite-local-modoclinica-1.0.md) descrevem as dependências e os dados sintéticos. As telas de cada domínio estão em `src/modules`, os componentes visuais em `src/design-system`, o cliente HTTP, os formulários e os utilitários em `src/shared` e os estilos básicos em `src/app/globals.css`. A organização e as regras de dependência, verificadas pelo `npm run lint`, estão no [plano do frontend](../docs/1.0/plano-frontend-modoclinica.md#estrutura-alvo).

## Componentes e testes

Os componentes de `src/design-system` se dividem em átomos, moléculas, organismos e templates, e as telas os importam de `@/design-system`. Os estilos ficam em `src/design-system/tokens/components.css`. O [tema](src/design-system/tokens/theme.css) é a fonte das cores e sombras do app e do Storybook. `tokens.css` guarda tipografia, tamanho, densidade e movimento. A story `Catálogo/Matriz` reúne os componentes para revisão visual.

Para trocar uma cor, ajuste os três canais RGB de `--palette-*` em `theme.css`. O valor se propaga a todos os papéis e efeitos que o usam. Nos componentes, use papéis como `var(--primary)`, `var(--surface)` e `var(--danger)`. Quando precisar de uma cor própria para um papel, procure primeiro a tripla RGB na paleta. O teste `unit-tests/tokens.test.mjs` verifica contraste, aliases e duplicações.

O Storybook documenta os componentes nos temas claro e escuro, nas três densidades e nas larguras de 360, 768 e 1440 px. As stories ficam ao lado do componente, em arquivos `*.stories.tsx`, e simulam a API com o MSW. Rode o Storybook separadamente do produto, pelo npm, fora do Docker Compose.

No menu do Storybook, **Componentes de domínio** abre os controles e formulários de cada módulo isoladamente. Em **Módulos** ficam as telas completas e as jornadas de teste. Use **Catálogo → Matriz** para comparar o design system entre temas e larguras.

| Comando | O que faz |
|---|---|
| `npm run storybook` | Abre o catálogo em `http://localhost:6006`. |
| `npm run storybook:check` | Confere se os componentes públicos do design system, domínios (`ui/`) e formulários compartilhados aparecem em stories. |
| `npm run storybook:catalog` | Gera o build estático e abre cada story no Chromium, isolando o contexto e executando o `play`. |
| `npm run build-storybook` | Gera o catálogo estático em `storybook-static/`. |
| `npm run test:unit` | Roda os testes de `unit-tests/` no Vitest, em Node. |
| `npm run test:components` | Roda as stories como testes no Chromium, incluindo a verificação de acessibilidade do axe. |
| `npm run test:coverage` | Roda os dois projetos com cobertura V8. Exige 95% nas quatro métricas globalmente, por módulo e no design system, e 95% nas linhas e ramificações alteradas desde a base do PR. |

Antes de `test:components` e `test:coverage`, instale o Chromium com `npx playwright install chromium`. Se a porta do Vitest estiver indisponível, defina `VITEST_BROWSER_PORT` com uma porta livre. Consulte o [plano do frontend](../docs/1.0/plano-frontend-modoclinica.md#cobertura-mínima-de-95) para o escopo medido.

O CI aceita stories individuais ou agrupadas. Use `meta.story(...)` com um `component` nos metadados, ou renderize o componente no exemplo. O comando aponta o arquivo e a exportação ausente. As verificações de interação e acessibilidade continuam rodando no Chromium.

### Como escrever e validar stories

- Liste os estados reais do componente antes de criar ou alterar stories. Inclua o estado inicial, preenchimento, interação, espera, sucesso, vazio, erro, nova tentativa e restrição quando aplicáveis. Registre o caso e a expectativa no PR. Use o [backlog de cenários](../docs/1.0/backlog-storybook-modoclinica.md) como referência.
- Dê um nome que descreva o estado ou a jornada. Para um campo de texto, casos distintos podem mostrar vazio, preenchido com texto, senha mascarada e inválido com mensagem vinculada. Agrupe variantes quando o teste consegue identificar cada uma.
- Use `play` para verificar o estado visível e acionar as interações relevantes pelo papel ou nome acessível. Uma ação habilitada precisa funcionar com dados sintéticos no catálogo. Simule explicitamente as requisições de leitura e escrita com MSW e confira os resultados observáveis, incluindo a ausência de chamadas indevidas.
- Uma story de erro esperado contém fixture e asserção específicas para o feedback e para a recuperação quando aplicável. Exceção de JavaScript, requisição sem mock e um aviso inesperado no caminho de sucesso são defeitos da story ou do componente. Registre a causa antes de ajustar o cenário.
- Use teclado e axe. Verifique tema, tamanho de tela e movimento reduzido quando alterarem o comportamento. Rode `npm run storybook:check`, `npm run test:components` e, para validar a entrega, `npm run test:coverage`. Confira também o cenário manualmente no Storybook se a mudança afetar a apresentação.

Ao adicionar ou renomear uma story, atualize `.storybook/scenarios.json` com o ID do `index.json` do build e os casos que ela verifica. Registre a largura quando o cenário depender do viewport. O CI compara a matriz com o build e o relatório do Vitest, exige execução aprovada do `play` e abre cada entrada em uma sessão limpa. Falhas informam o ID e o diagnóstico em `coverage/storybook-catalog/results.json`, com capturas quando disponíveis. [Plano de cenários](../docs/1.0/backlog-storybook-modoclinica.md)

O verificador usa uma porta local livre escolhida pelo sistema. Defina `STORYBOOK_CATALOG_PORT` com uma porta livre caso a configuração de rede local exija uma porta específica.

### Contrato da API

Com a API C# local em execução, use `npm run openapi:update` para sincronizar o
snapshot e gerar os tipos. Passe a URL por argumento quando a porta for diferente.
`npm run openapi:check` compara os tipos com o snapshot. A suíte HTTP compara o
snapshot com o documento publicado pelo backend e ignora o endereço temporário
da instância que o publicou.
