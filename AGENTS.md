# Modo Clínica

Use o [plano de qualidade](docs/plano-testes-modoclinica.md) e o [aceite local](docs/1.0/aceite-local-modoclinica-1.0.md) para alinhar a implementação aos requisitos. A stack do produto usa Next.js, C#, PostgreSQL e Mailpit.

## Contrato obrigatório de testes

Este contrato vale para toda mudança, incluindo as feitas por agentes de IA. Antes de editar código, leia a issue e os requisitos aplicáveis. Antes de declarar a tarefa concluída, execute as verificações pertinentes e registre as evidências.

- Identifique o comportamento que muda, os casos críticos afetados e as permissões relevantes. Use os IDs da matriz quando disponíveis.
- Inclua ou atualize testes para sucesso, rejeições e limites aplicáveis. Em correção, prove o cenário que falha antes e passa depois. Em regras de agenda, preço, isolamento e privacidade, verifique o efeito persistido e o escopo pertinente.
- Escolha a camada mais direta. Use xUnit para regras puras, PostgreSQL real para integridade e concorrência, contrato HTTP para a API e Playwright para jornadas no navegador.
- Ao criar ou alterar um componente público em `frontend/src/design-system`, `frontend/src/modules/*/ui` ou `frontend/src/shared/forms`, inclua ou atualize uma story que o renderize, individualmente ou em um grupo. Acrescente interações e estados relevantes. Execute `npm run storybook:check` na pasta `frontend` e os testes de componente afetados.
- Para mudanças de UI, registre os casos aplicáveis da story, incluindo falha e recuperação quando o fluxo as oferecer. Exercite as ações com `play` e valide o estado resultante. Use MSW para toda chamada de API que a ação fizer no catálogo. Teste explicitamente os erros simulados e trate exceções ou chamadas sem mock como falhas. Siga as [instruções do Storybook](frontend/README.md#como-escrever-e-validar-stories).
- Atualize `frontend/.storybook/scenarios.json` com os casos das stories criadas ou alteradas. Para alterações no catálogo, rode também `npm --prefix frontend run storybook:catalog`. O CI exige que toda entrada registrada execute no Vitest e no catálogo estático.
- Execute as suítes afetadas com dados sintéticos. Use os comandos e o escopo de CI do plano de qualidade. Em mudanças que cruzam o contrato C#/Next.js, valide a API e o cliente. Em mudanças exclusivamente documentais, revise o diff e confirme o check agregado quando houver PR.
- No PR, registre a regra verificada, os testes, os comandos, os resultados e o check do CI. Registre verificações bloqueadas ou dispensadas com motivo, evidência equivalente quando disponível e condição para concluí-las. Uma validação obrigatória pendente impede merge.
- Preserve asserções, isolamento, gates e limiares. Mudanças em snapshots, expectativas, exclusões de cobertura, testes ignorados ou limiares exigem justificativa baseada no requisito e revisão explícita.

## Cores do frontend

- Defina a paleta e as cores com transparência em [`theme.css`](frontend/src/design-system/tokens/theme.css). Declare cada cor-base RGB uma vez e reutilize seus canais para sombras, foco e sobreposições. Ao alterar uma cor, verifique os papéis que usam o mesmo valor nos temas claro e escuro.
- Em componentes, ícones inline, estilos e stories, use os tokens semânticos com `var(--token)`. Use `currentColor` para herdar o primeiro plano e `transparent` quando o efeito exigir ausência de cor. Cores de arquivos de imagem autônomos pertencem ao próprio arquivo.
- Para mudanças de tema, rode `npm --prefix frontend run test:unit` e confira a story **Catálogo → Matriz** nos dois temas. A suíte unitária verifica contraste, referências, duplicações e literais de cor fora do tema.
