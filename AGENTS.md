# Modo Clínica

Use o [plano de qualidade](docs/plano-testes-modoclinica.md) e o [aceite local](docs/aceite-local-modoclinica-1.0.md) para alinhar a implementação aos requisitos. A stack do produto usa Next.js, C#, PostgreSQL e Mailpit.

## Mudanças de comportamento

- Identifique na issue o comportamento que muda, os casos críticos afetados e as permissões relevantes. Use os IDs da matriz quando disponíveis.
- Inclua ou atualize testes para sucesso, rejeições e limites aplicáveis. Em correção, prove o cenário que falha antes e passa depois. Em regras de agenda, preço, isolamento e privacidade, verifique o efeito persistido e o escopo pertinente.
- Escolha a camada mais direta. Use xUnit para regras puras, PostgreSQL real para integridade e concorrência, contrato HTTP para a API e Playwright para jornadas no navegador.
- Execute as suítes afetadas com dados sintéticos. No PR, registre o comando, o resultado e a ligação com os critérios. Explique exceções com evidência equivalente e condições para encerrá-las.
- Preserve asserções, isolamento, gates e limiares durante refatorações. Toda alteração deliberada no comportamento esperado precisa estar respaldada pelo requisito e pela revisão.
