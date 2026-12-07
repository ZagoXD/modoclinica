# OWASP ASVS 5.0.0 — plano de verificação da Modo Clínica

Baseline do projeto em 3 de dezembro de 2026. **Nível 2** para todos os controles aplicáveis a cada versão, com controles de nível 3 selecionados por risco para acessos privilegiados, dados sensíveis, segredos e isolamento. A meta é uma verificação demonstrável por versão. Este arquivo registra critérios e evidências esperadas. [Padrão e arquivos oficiais OWASP](https://asvs.owasp.org/downloads/)

## 1. Escopo e evidência

O escopo inclui o site principal, painel, administração da plataforma, API C#, PostgreSQL, sessões, backups, filas, arquivos e a configuração de produção sob controle da equipe. A 2.0 inclui sites por domínio, publicação, arquivos de tema e webhooks da Twilio. A 3.0 inclui integração OpenAI, estado de conversas, execução de ferramentas e encaminhamento humano.

- Antes de avaliar uma versão, extrair da distribuição oficial os itens de nível 1 e 2 e os itens de nível 3 selecionados. Usar IDs completos no formato do OWASP, como **v5.0.0-1.2.1**. O quadro abaixo orienta o projeto por capítulo; a matriz oficial por requisito é o instrumento de verificação.
- Registrar item, versão, componente, aplicabilidade e justificativa, responsável, teste ou revisão, evidência, data e resultado. Estados sugeridos: pendente, conforme, não conforme e não aplicável. Justificar itens sem aplicação, inclusive por versão. Reavaliar se uma funcionalidade entrar no escopo.
- Vincular cada aprovação ao commit, configuração e ambiente verificados. Validar com dados sintéticos, ao menos duas clínicas e papéis distintos, além de dois dentistas no mesmo tenant. Guardar evidências sem dados pessoais ou segredos.
- Aprovar entrada em produção com os controles aplicáveis de nível 1 e 2 e os selecionados do nível 3 verificados. Bloquear a entrega com falha crítica/alta ou falha de isolamento, autorização, sessão, integridade de agenda, proteção de dados ou verificação de fornecedores. Mudanças de escopo exigem registro e revisão do risco.

## 2. Controles por capítulo

| Capítulo | Como aplicar no produto | Evidência mínima |
|---|---|---|
| V1 Codificação e sanitização | Renderizar texto e configurações em contexto seguro, parametrizar banco, validar links e limitar personalização a componentes aprovados. | Revisão da renderização, consultas e componentes de edição do site. |
| V2 Validação e lógica de negócio | Validar no servidor regras de agenda, preço, plano, status e idempotência. Limitar abuso de login e fluxos públicos. | Testes de transição, validações, duplicidade e concorrência de reservas com PostgreSQL. |
| V3 Segurança do frontend web | Sessão preferencialmente em cookie HttpOnly, Secure e SameSite compatível com o fluxo, proteção CSRF quando aplicável, políticas de conteúdo e de origem. Segregar as origens do painel e dos sites públicos. | Verificar cabeçalhos, configuração de cookie, formulários, política de origem e respostas de domínios personalizados. |
| V4 API e serviços web | Contrato e tipos explícitos, limites de corpo e taxa, autorização por operação, verificação de origem e assinatura de webhooks da 2.0. | Contrato HTTP, limites testados e webhooks recusados quando não verificados. |
| V5 Arquivos | Na 2.0 admitir somente mídia prevista no editor, com tamanho e tipo validados pelo conteúdo, processamento seguro e armazenamento separado. | Revisão de limites, processamento, publicação e acesso aos uploads. |
| V6 Autenticação | Contas nominativas, MFA para operador e proprietário administrativo, recuperação com token curto e de uso único, revogação e proteção contra abuso. | Testes de recuperação, MFA, autenticação e desativação, com fluxos de implantação sem credenciais demo. |
| V7 Sessão | Expirar, renovar, revogar e encerrar sessões. Invalidar após desativação e alterações críticas. | Testes de criação, expiração, renovação e revogação em duas sessões. |
| V8 Autorização | Negar por padrão. Usar clínica autenticada e vínculo ao dentista para limitar dados e ações. Operador de plataforma tem superfície separada e acesso de suporte auditado. | Matriz de perfis e objetos, incluindo agenda, notas, exportação, IDs relacionados e tarefas. |
| V9 Tokens autocontidos | Se houver JWT, validar assinatura, algoritmo, emissor, audiência e validade. Manter escopos mínimos e estratégia de rotação. | Revisão de configuração e testes de aceitação/rejeição. Justificar itens sem uso de JWT. |
| V10 OAuth e OIDC | Avaliar se houver provedor de identidade ou delegação OAuth. Se adotado, controlar redirecionamento, escopos, vínculo de sessão e armazenamento de credenciais conforme o padrão. | Registrar aplicabilidade e executar teste do fluxo real quando adotado. |
| V11 Criptografia | Usar bibliotecas e serviços aprovados, hashes adequados, cofre e rotação. Separar credenciais por ambiente e limitar os acessos. | Inventário de segredos, política de chaves, testes de rotação e recuperação. |
| V12 Comunicação segura | TLS válido, verificação de certificados nas integrações e HTTPS nos sites e no painel. | Medição da configuração em homologação, renovação do domínio piloto e teste de falha do certificado. |
| V13 Configuração | Produção sem contas demo, modo debug ou banco público. Restringir tráfego, origem, serviços externos e saída de rede. | Revisão do deploy e configuração efetiva, análise de dependências e imagens no CI. |
| V14 Proteção de dados | Minimizar exposição, aplicar isolamento de arquivos e cache, proteger dados em repouso e testar exportação, retenção e backups. | Revisar banco, respostas públicas, logs e restauração. Cruzar com [critérios LGPD](lgpd-modoclinica.md). |
| V15 Código e arquitetura | Modelar ameaças, documentar fronteiras e autorizações, revisar dependências, analisar código e registrar decisões sobre provedores. Na IA, validar ferramentas e parâmetros no backend. | Modelo por versão, revisões, inspeção do pipeline e testes contra violações de política da IA. |
| V16 Logs e erros | Registrar eventos de segurança, disponibilidade e auditoria sem conteúdo sensível. Padronizar erros e alertas. | Simulação de incidente, tentativa sem permissão, falha de envio e recuperação de trilha. |
| V17 WebRTC | Fora do escopo atual. Reavaliar caso exista transmissão de voz ou vídeo por WebRTC. WhatsApp de texto não exige esse transporte na aplicação. | Decisão de aplicabilidade registrada por versão. |

Índice de capítulos e referências de implementação. [OWASP ASVS](https://asvs.owasp.org/) · [Índice do OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/IndexASVS.html)

## 3. Validação por versão

A [matriz da implantação](1.0/asvs-5-0-0-matriz-implantacao.csv) usa os 345 IDs da distribuição ASVS 5.0.0. A revisão de aplicabilidade usa a topologia da release `5263ddb0eccffedaf9f4a592062d5bcf8386d7df`, os [ensaios de dev e produção](1.0/homologacao-aws-1.0.md) e a configuração de borda verificada na homologação. A engenharia mantém a matriz e vincula evidências aos deploys. Gustavo responde pela aceitação operacional do piloto.

O estado **conforme** exige evidência da implementação ou do ambiente conforme a natureza do requisito. **Parcial** indica evidência de parte do controle. **Pendente** indica uma verificação identificada que ainda precisa de evidência. **Não conforme** indica uma lacuna encontrada. **Não aplicável** registra a ausência da capacidade à qual o requisito se dirige. **Não selecionado** identifica o requisito de nível 3 que ficou fora da seleção por risco da 1.0 e tem a decisão registrada na linha correspondente.

O recorte de nível 3 concentra proteção adicional em credenciais e sessões, dados clínicos, concorrência, dependências e fronteiras de rede. O piloto usa cobrança simulada, assets próprios e nenhuma integração de entrada da 2.0. A revisão de riscos deve ser atualizada antes de liberar sites por domínio, upload de arquivos ou cobranças reais. O fechamento da preparação da matriz é independente da aprovação de todos os controles para a abertura do piloto.

Os ambientes publicados usam o cookie `__Host-odonto_session` com `Secure`, `HttpOnly`, `SameSite=Strict` e `Path=/`. O prefixo restringe a sessão ao host que a emite. O nome antigo continua funcional no desenvolvimento local por HTTP. Na promoção da mudança para dev e produção, sessões abertas com o cookie antigo exigem novo login.

| Caminho | Credencial e emissão de sessão |
| --- | --- |
| Login de qualquer perfil em produção | Senha e verificação de desafio MFA antes da emissão do cookie. A renovação preserva a evidência do segundo fator e o limite de duração da sessão. |
| Login de teste | Em dev AWS, a exceção de senha simples vale só na origem sintética configurada. A stack local mantém MFA para os perfis privilegiados e testa adicionalmente a política geral. |
| Convite e redefinição | Token vinculado à conta e à finalidade. O consumo altera a credencial, revoga sessões anteriores e leva o usuário à autenticação normal. |
| Troca de senha | Uma sessão ativa e a senha atual autorizam a mudança, que revoga as sessões e não emite outra. Um novo login aplica a política de MFA do perfil. |
| Renovação e logout | Renovação exige sessão válida e mantém o vencimento original. Logout remove a sessão do banco. |

O limitador de identidade aplica 12 tentativas por minuto por caminho e origem nos ambientes publicados. O frontend recebe o endereço fornecido pela Cloudflare e o autentica para a API com HMAC e chave distinta por implantação. A API só usa o valor assinado para particionar a taxa. Na ausência de prova válida, usa o endereço da conexão. O aplicativo não persiste esse endereço. Uma rede compartilhada pode dividir a mesma cota, e o contador por IP não bloqueia permanentemente uma conta.

Em **Minha conta**, cada perfil pode trocar a própria senha com uma sessão ativa e a senha atual. O servidor registra a ação e revoga todas as sessões, os links da conta e os desafios MFA pendentes na mesma transação. No próximo acesso, a política de MFA do perfil continua valendo. Convite, redefinição e troca autenticada compartilham a validação de senha. A lista contextual inclui Modo Clínica, OdontoMais, Gustavo Dev e os nomes dos perfis. Para identificar variantes óbvias, a comparação ignora espaços, números e pontuação. Essa transformação serve só para a validação. A senha armazenada e a comparação de login usam a entrada original.

A validação compartilhada consulta localmente as primeiras 6.000 senhas distintas do corpus XATO ordenado por frequência que atendem ao intervalo de 12 a 128 unidades UTF-16 da política. O artefato contém somente impressões SHA-256 sobre as sequências UTF-8 originais. SHA-256 serve para consulta à lista e a aplicação continua armazenando as credenciais com o `PasswordHasher`. A consulta não transmite senhas nem seus hashes para fora da aplicação. Para atualizar o artefato, fixe a revisão da fonte, filtre as entradas decodificáveis em UTF-8 dentro do intervalo, mantenha a ordem de frequência até atingir 6.000 entradas únicas e grave as impressões ordenadas lexicograficamente em blocos binários de 32 bytes. Atualize a referência, a licença e o teste de integridade junto com o arquivo. [Origem e ordenação do corpus](https://github.com/danielmiessler/SecLists/blob/66fffe1c4a2cd5318d6dd33259762717e9e2a09a/Passwords/Common-Credentials/README.md#xato-net-10-million-passwordstxt) · [Licença incluída](../backend-dotnet/src/Odonto.Api/Identity/RejectedPasswords.LICENSE.txt)

Códigos TOTP são aceitos apenas no intervalo corrente de 30 segundos. O intervalo usado é registrado para impedir reuso. Em caso de relógios divergentes, a pessoa pode sincronizar o dispositivo e usar o próximo código ou recorrer a um dos códigos de recuperação disponíveis. O desafio de autenticação dura cinco minutos.

A implantação que ativa MFA para todos os perfis exige que a sessão traga a prova registrada pela etapa de segundo fator. Sessões anteriores sem essa prova precisam de novo login em produção. A recuperação assistida após perder tanto o autenticador quanto os códigos de recuperação permanece na ASVS-02.

A sessão padrão termina após 30 minutos de inatividade ou oito horas desde o login. A opção **Manter conectado** emite um cookie persistente e permite retomar a sessão durante os sete dias após o login, inclusive depois de fechar o navegador. Essa opção amplia o tempo de exposição em computadores compartilhados. A renovação troca o token e preserva a hora-limite original. Logout, alterações de credencial e desativação de usuário revogam as sessões conforme o contrato. O MFA continua obrigatório conforme a política do ambiente. Os casos de contrato HTTP se encontram em `SessionContract`. [Matriz da implantação](1.0/asvs-5-0-0-matriz-implantacao.csv)

- **1.0.** Portal e painel em homologação com C# e PostgreSQL. Exigir matriz de acessos com duas clínicas e dois dentistas, autenticação e recuperação, concorrência da agenda, revogação, auditoria, teste de restauração e revisão de dependências. Em cadastros e preços, verificar proteção de CPF e carteirinha, autorização de edição de CRO e tabelas e revalidação de modalidade e cotação no servidor. Corrigir as lacunas do legado em sessão, permissão das ações e concorrência.
- **2.0.** Exigir verificação da titularidade ou autorização de controle do domínio, isolamento por hostname, cache e mídia, publicação e retorno, assinatura Twilio pelo contexto de subconta, rejeição de vínculos desconhecidos e deduplicação de eventos. Testar falhas, alertas e recuperação nas integrações.
- **3.0.** Usar uma credencial interna de projeto por ambiente, com limites duros por clínica na Modo Clínica. Verificar isolamento de configuração, memória, contexto e ferramentas, tratamento de conteúdo não confiável, handoff e auditoria. Testar que a IA permanece dentro das ferramentas e ações autorizadas, com validação independente da resposta do modelo e intervenção humana para exceções.
