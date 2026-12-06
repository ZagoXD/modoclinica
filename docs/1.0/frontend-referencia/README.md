# Referência visual do frontend antes do redesenho

Capturas da interface da 1.0 tiradas na FE-01 do [plano do frontend](../plano-frontend-modoclinica.md), para comparar com as telas redesenhadas. Stack padrão do Compose, dados sintéticos e perfil de recepção (`recepcao@clinica.example.test`) nas telas do painel. Cada tela tem capturas em 360, 768 e 1440 px, com a página inteira.

| Arquivo | Rota | Wireframe |
|---|---|---|
| `w01-site-*.jpg` | `/` | W01 |
| `w02-login-*.jpg` | `/login` | W02 |
| `w03-painel-*.jpg` | `/painel` | W03 |
| `w04-agenda-*.jpg` | `/agenda` | W04 |
| `w05-pacientes-*.jpg` | `/cadastros` | W05 |
| `w06-equipe-*.jpg`, `w06-catalogo-*.jpg` | `/equipe`, `/catalogo` | W06 |
| `w07-configuracoes-*.jpg` | `/configuracoes` | W07 |

A tela de operação exige MFA do perfil de operação e fica fora destas capturas; a jornada Playwright de provisionamento a exercita.

## Base visual Clareza (FE-04)

A pasta `fe-04/` registra as telas W01 a W04 depois dos tokens, da Manrope local e dos temas, em 360 e 1440 px. Os arquivos terminam em `-claro-<largura>.jpg` ou `-escuro-<largura>.jpg`. O tema segue `prefers-color-scheme`; as capturas usam a emulação de esquema de cor do Playwright.
