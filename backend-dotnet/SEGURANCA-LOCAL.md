# Evidências de segurança local da Modo Clínica 1.0

A verificação usa duas clínicas sintéticas e uma delas tem dois dentistas. O CI inicia PostgreSQL novo, aplica as migrações e executa o contrato HTTP. Os resultados são vinculados ao commit do PR. As referências de verificação integral continuam nos documentos aprovados de [ASVS](../docs/asvs-5-modoclinica.md) e [LGPD](../docs/lgpd-modoclinica.md).

| Controles | Verificação local |
| --- | --- |
| V1.2.1 e V1.2.4 | React renderiza valores como texto. As projeções SQL são fixas e os filtros e conteúdos enviados pelo usuário são parâmetros Dapper. |
| V2.2.1–V2.2.3 e V8.2.1–V8.2.3 | Matriz HTTP de duas clínicas e dois dentistas. Listagem, detalhe, notas e agenda respeitam sessão e vínculo. PostgreSQL protege vínculos e impede dupla reserva. O servidor recalcula preço e disponibilidade. |
| V3.3.2, V3.3.4 e V7.2.1–V7.2.4 | Cookie HttpOnly e SameSite, referência aleatória verificada no servidor, proxy na mesma origem e renovação. Playwright confere a presença do cookie e a ausência de token no armazenamento do navegador. |
| V3.4.2–V3.4.6 e V4.1.1 | O proxy rejeita escrita de origem externa. CSP com nonce por resposta, frame-ancestors, nosniff e referrer policy são aplicados pelo frontend. O contrato HTTP exerce Content-Type, cabeçalhos da API e cache privado. |
| V6.3.1–V6.3.4 e V6.4.1–V6.4.3 | Limitação de requisição, TOTP administrativo, códigos de recuperação de uso único, links com validade e revogação via Mailpit. Os testes do navegador exercitam recuperação, link vencido e reutilização. |
| V7.4.1–V7.4.4 | Logout visível no painel e revogação no servidor. A recuperação invalida a sessão anterior. A API revoga sessões ao desativar uma conta. |
| V14.2.1–V14.2.3 | Buscas por nome, CPF e telefone enviam JSON no corpo. Respostas de dados privados usam no-store. Conteúdo clínico e mensagens permanecem na stack sintética, com links de conta de uso único e política no-referrer. |
| V11, V13, V15 e V16 | Carteirinha, fila de e-mail e exportação recebem proteção de aplicação. CI roda Gitleaks, auditoria NuGet e npm. Logs operacionais por rota e identificador, com falha de prontidão sanitizada no [ensaio operacional](OPERACAO-LOCAL.md). |
| LGPD-03, LGPD-05 e LGPD-07 | Cadastro de menor com responsável, CPF mascarado em listagem, isolamento de notas e carteirinha, exportação de dois cadastros do titular após verificação, uso único e auditoria. |

A referência dos IDs é a [distribuição ASVS 5.0.0](https://asvs.owasp.org/downloads/). A API usa tokens opacos. JWT, OAuth/OIDC, WebRTC, uploads e webhooks externos ficam fora do recorte da 1.0. V3.3.1, V3.4.1 e V12 exigem validação do tráfego e dos atributos HTTPS no ambiente implantado. Proteção de chaves e backups, lista de fornecedores e descarte definitivo estão no [roteiro para uso real](../docs/1.0/aceite-local-modoclinica-1.0.md#pendências-para-hospedagem-e-uso-de-dados-reais).

## Exercício local de incidente

O ensaio registra uma falha controlada do PostgreSQL. A API responde 503 em readiness, permanece viva e volta a responder 200 depois que o banco retorna. O roteiro verifica que o aviso aparece nos logs sem o marcador de dado privado enviado à busca. A regressão de acesso revoga uma concessão de suporte e confirma a recusa após a revogação. No exercício de recuperação, a troca de senha revoga a sessão anterior. Antes do piloto com dados reais, repetir o exercício com o canal de comunicação da clínica e registrar a hora da ciência, os componentes afetados e as ações de contenção.
