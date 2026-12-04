# Evidências de segurança do backend 1.0

A verificação usa duas clínicas sintéticas e uma delas tem dois dentistas. O CI inicia PostgreSQL novo, aplica as migrações e executa o contrato HTTP. Os resultados são vinculados ao commit do PR. As referências de verificação integral continuam nos documentos aprovados de [ASVS](../docs/asvs-5-odonto-mais.md) e [LGPD](../docs/lgpd-odonto-mais.md).

| Controles | Verificação local |
| --- | --- |
| ASVS V2, V4 e V8 | Matriz HTTP de duas clínicas e dois dentistas. Listagem, detalhe, notas e agenda respeitam o vínculo da sessão. PostgreSQL protege vínculos e impede dupla reserva. O servidor recalcula preço e disponibilidade. |
| ASVS V3 e V7 | Cookies de sessão com HttpOnly e SameSite, cabeçalho obrigatório nas mutações, renovação e revogação no logout e na redefinição. Testes HTTP conferem cabeçalhos contra cache, enquadramento, detecção de tipo e envio de referência nas respostas da API. |
| ASVS V6 e V11 | TOTP administrativo, códigos de recuperação de uso único, link com validade e revogação via Mailpit. Carteirinha, fila de e-mail e exportação recebem proteção de aplicação. |
| ASVS V13, V15 e V16 | Gitleaks no código do backend, auditoria NuGet de dependências diretas e transitivas altas ou críticas, build do contêiner e logs por rota sem URL completa. Restauro e limites medidos no [ensaio operacional](OPERACAO-LOCAL.md). |
| LGPD-03, LGPD-05 e LGPD-07 | Cadastro de menor com responsável, CPF mascarado em listagem, isolamento de notas e carteirinha, exportação de dois cadastros do titular após verificação, uso único e auditoria. |

A API usa tokens opacos, portanto JWT, OAuth/OIDC e WebRTC ficam sem aplicação neste backend. O mesmo vale para uploads e webhooks externos da 1.0. Cabeçalhos do navegador, acessibilidade e políticas de origem do site serão medidos após a integração do frontend. TLS, proteção de chaves e backups no ambiente real, lista de fornecedores e descarte definitivo dependem da configuração de produção e da política de retenção aprovada.

## Exercício local de incidente

Cenário sintético de suspeita de acesso indevido durante suporte. A regressão verifica diagnóstico restrito, revoga a concessão e confirma a recusa após a revogação. No exercício complementar de recuperação, a troca de senha revoga a sessão anterior. A trilha mostra eventos pelo identificador, sem registrar o conteúdo do atendimento. Para conduzir uma simulação com a clínica, registre hora da ciência, clínica e componentes afetados, concessão e ações de contenção. Encaminhe a avaliação para a clínica controladora pelo canal definido antes do piloto real. O exercício local usa exclusivamente dados sintéticos.
