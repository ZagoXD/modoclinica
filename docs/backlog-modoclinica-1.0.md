# Modo Clínica 1.0 — backlog de implementação

**Status:** backend C# 1.0 disponível para integração local. As fontes de escopo são a [especificação 1.0](especificacao-modoclinica-1.0.md), os [wireframes](wireframes-modoclinica-1.0.md), o [levantamento](levantamento-modoclinica.md) e os critérios aprovados de [LGPD](lgpd-modoclinica.md) e [ASVS](asvs-5-modoclinica.md).

## Organização das entregas

- Uma branch por tarefa, com o nome proposto abaixo, e um PR para o repositório existente. O título começa com o ID da tarefa. Use prefixo pelo tipo de mudança, como `feature/` para funcionalidade, `fix/` para correção, `chore/` para manutenção e `test/` para testes. Criar a branch a partir de main quando suas dependências estiverem integradas. Se for preciso revisar trabalho dependente antes disso, marcar o PR como rascunho e explicitar a base.
- Cada PR descreve o comportamento, os critérios testados, os comandos executados e as evidências. Mudança visual inclui captura em desktop e celular. Mudança de API inclui atualização de contrato e testes. Mudança no banco inclui migração versionada e validação em banco vazio.
- A cada tarefa, executar as verificações aplicáveis e conservar a aplicação local funcional. Defeitos encontrados no legado são registrados como diferenças intencionais quando a especificação os corrige. O Django é referência temporária, e o banco C# começa limpo, com dados sintéticos.
- As tarefas sem estado indicado continuam planejadas. Em tarefas compartilhadas, marcar a entrega de backend separadamente quando a tela ou a validação ponta a ponta depender do frontend. **Done** indica implementação e aceite daquela tarefa, com integração registrada separadamente.
- A 1.0 é local. Assinaturas, pagamentos e eventos usam simulador, com checkout indisponível. Mercado Pago real, hospedagem, domínio próprio por clínica, WhatsApp e IA ficam nas versões posteriores. Resend é a decisão para produção; na 1.0 a entrega de e-mail é verificada no Mailpit.

## Ordem e dependências

Cada linha de tarefa indica seus predecessores obrigatórios. As faixas abaixo mostram a ordem de trabalho e onde os PRs podem avançar de forma independente depois de satisfeitas as dependências.

| Faixa | Tarefas | Resultado |
|---|---|---|
| Fundamento | OD1-01 a OD1-05 | CI inicial, contrato legado, solução C#, stack local e regras de acesso. |
| Acesso, operação SaaS e interface | OD1-06 a OD1-12 | Login, e-mail, MFA, planos, provisionamento, componentes e site principal. |
| Configuração e prontidão clínica | OD1-13 a OD1-17 | Unidades, equipe, catálogo, pacientes e preço. Pacientes e preço podem avançar em paralelo após o catálogo. |
| Atendimento | OD1-18 a OD1-21 | Disponibilidade, reservas, ciclo da consulta, painel e notificações. |
| Governança e fechamento | OD1-22 a OD1-25 | Privacidade, operação local, evidências de segurança, regressão E2E e gate de merge. |

Após OD1-01, a captura do contrato legado (OD1-02), a fundação C# (OD1-03) e a base visual (OD1-11) podem avançar independentemente. A base visual entra antes de login e telas que dependem de seus componentes. O contrato legado fica disponível durante a reconstrução; sua comparação com a API nova é retomada no fechamento.

## Situação do aceite

O [PR de fechamento do backend](https://github.com/ZagoXD/modoclinica/pull/23) colocou o C# como entrada padrão do Compose. O [CI após o merge](https://github.com/ZagoXD/modoclinica/actions/runs/47252250191) passou com 15 testes unitários C#, oito cenários HTTP C# e três cenários do contrato Django, além de build, lint e análise de dependências e segredos.

| Tarefas | Aceite registrado | Para fechar |
|---|---|---|
| OD1-01 a OD1-05 | Fundação e infraestrutura local concluídas. CI inicial, referência Django, base ASP.NET Core, Compose/Mailpit e matriz básica de autorização validados. | — |
| OD1-06 a OD1-10 | APIs de acesso, recuperação, MFA, assinatura simulada e gestão de contas integradas. | Integrar as telas e validar no navegador, incluindo link vencido, conta desativada, revogação e suspensão. |
| OD1-11 | Implementação da interface planejada. | Componentes, navegação, acessibilidade e estados de carregamento, envio, vazio, sucesso e erro nos tamanhos aprovados. |
| OD1-12 a OD1-17 | APIs comercial, de unidades/equipe, catálogo, pacientes e cotação integradas. | Conectar site e painel, conferir permissões e critérios clínicos nos fluxos completos. |
| OD1-18 a OD1-22 | Disponibilidade, agenda transacional, histórico, notificações e governança exercitados pela API. | Evidenciar os casos de aceite ainda sem cenário dedicado e validar o comportamento das telas que usam essas operações. |
| OD1-23 | Ensaio local de carga e restauração concluído, com logs por rota. | Completar a evidência de sanitização dos alertas e demonstrar RPO, RTO e operação contínua no ambiente que será usado com dados reais. |
| OD1-24 | Evidências locais de sessão, MFA, isolamento e direitos do titular registradas. | Completar a matriz por requisito ASVS aplicável ao alvo C#/Next.js e registrar o exercício de incidente. Antes do uso real, validar os itens dependentes de implantação e a política de retenção. |
| OD1-25 | Contratos HTTP e instalação limpa do backend validados. | Automatizar E2E no navegador, mapear evidências dos fluxos F01–F10 e CL-01–CL-07, ativar proteção da `main` e verificar que um PR com falha controlada é bloqueado. |

O [guia da API](../backend-dotnet/README.md) registra a integração do Next.js. O [ensaio de operação](../backend-dotnet/OPERACAO-LOCAL.md) e as [evidências de segurança](../backend-dotnet/SEGURANCA-LOCAL.md) descrevem o ambiente e os controles que foram exercitados.

### Proteção da main

O [ruleset da main](https://github.com/ZagoXD/modoclinica/rules/28717021) deve mirar `refs/heads/main` e exigir PR, branch atualizada e os checks do GitHub Actions. O check **CI required** sempre roda e exige sucesso nos jobs selecionados e dispensa apenas os jobs fora do escopo. Os checks por área continuam visíveis:

- `Formatting and lint`
- `Docker build`
- `Backend unit tests`
- `Backend PostgreSQL integration tests`
- `.NET build and tests`
- `.NET HTTP contracts with PostgreSQL`

Quando o CI publicar o check de navegador, incluir esse resultado na decisão de **CI required**. A opção **Automatically delete head branches**, em **Settings → General → Pull Requests**, permite limpar branches após os merges. [Checks obrigatórios e jobs dispensados](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)

## Fundamento

### OD1-01 — Base revisável e CI inicial

- **Status:** Done. Documentação e CI inicial já estão em main, com [execução verde](https://github.com/ZagoXD/modoclinica/actions/runs/47234983111).

- **Branch** `chore/od1-01-ci-base` · **Depende de** —.
- **Definição.** Integrar a documentação aprovada e a CI já preparada para Django/Next.js.
- **Objetivo.** Estabelecer PRs verificáveis desde a primeira mudança.
- **Escopo.** Levantamento, especificação, wireframes, backlog, LGPD/ASVS, workflow existente e testes unitários locais.
- **Arquitetura.** GitHub Actions para PR e push na `main`, com formatação de arquivos alterados, lint, build Docker e testes separados. A detecção do diff seleciona frontend, C# e Django. Documentação pura dispensa os jobs de produto. Mudanças no workflow ou caminhos sem classificação executam todas as áreas.
- **Critérios de aceite.** PR exclusivo do frontend dispensa testes dos backends. PR exclusivo do C# dispensa a suíte Django e o build do frontend. PR exclusivo de documentação dispensa as três áreas. Mudanças mistas executam as áreas afetadas. O check **CI required** é publicado sempre e falha se um job necessário falhar, for cancelado ou for dispensado.

### OD1-02 — Referência de comportamento Django

- **Status:** Done. Suíte HTTP aprovada em PostgreSQL isolado, com duas clínicas sintéticas. [PR #2](https://github.com/ZagoXD/modoclinica/pull/2).

- **Branch** `test/od1-02-contrato-legado` · **Depende de** OD1-01.
- **Definição.** Capturar os contratos operacionais do backend existente.
- **Objetivo.** Fornecer evidência para manter comportamentos aceitos e identificar diferenças intencionais.
- **Escopo.** Inventário HTTP, clientes Next.js, efeitos persistidos, permissões e exemplos de resposta para cadastros, agenda e configurações.
- **Arquitetura.** Suíte HTTP independente de framework executada em Django isolado com PostgreSQL e fixtures sintéticas. Contratos novos ou correções usam cenários alvo próprios.
- **Critérios de aceite.** As rotas relevantes e os consumidores estão mapeados; duas clínicas isoladas exercitam a API; cada diferença deliberada aponta para a regra 1.0; a suíte fica reaproveitável no C#.

### OD1-03 — Fundação ASP.NET Core

- **Status:** Done. Build, teste, imagem, OpenAPI e health verificados localmente. [PR #1](https://github.com/ZagoXD/modoclinica/pull/1).

- **Branch** `chore/od1-03-fundacao-dotnet` · **Depende de** OD1-01.
- **Definição.** Criar a solução C# e seus pontos de entrada.
- **Objetivo.** Viabilizar migração por módulo com execução e validação repetíveis.
- **Escopo.** API ASP.NET Core .NET 10 LTS, OpenAPI, configuração, health checks, padrão de erro, migrações e projetos de teste.
- **Arquitetura.** Monólito modular sobre PostgreSQL, versão de SDK fixada, logs estruturados e contratos HTTP versionados conforme a especificação; restaurar dependências com configurações reproduzíveis.
- **Critérios de aceite.** A API sobe e responde ao health check; o contrato inicial é gerado; migrações funcionam em PostgreSQL vazio; CI roda build Release, formatação C# e testes disponíveis.

### OD1-04 — Compose local, fixtures e e-mail de teste

- **Status:** Done. Compose C# em PostgreSQL limpo, Mailpit local e duas clínicas idempotentes, verificados após reinício.

- **Branch** `chore/od1-04-ambiente-local` · **Depende de** OD1-03.
- **Definição.** Montar o ambiente local integrado e reproduzível.
- **Objetivo.** Permitir que qualquer desenvolvedor valide a 1.0 sem serviços pagos ou dados reais.
- **Escopo.** Compose do frontend, API, PostgreSQL e Mailpit, caixas locais, configuração de exemplo, seed inicial e guia de execução.
- **Arquitetura.** Serviços em rede local; SMTP interno e UI Mailpit em loopback; perfis de seed por ambiente, relógio controlável em testes e bancos descartáveis por suíte.
- **Critérios de aceite.** Instalação limpa sobe pelo Compose; rodar o seed duas vezes não duplica registros; duas clínicas têm dados distintos; nenhum token de provedor é necessário; cenários de negócio são ampliados pelas tarefas responsáveis.

### OD1-05 — Modelo da clínica, autorização e trilha básica

- **Status:** Done no backend. O contrato HTTP verifica duas clínicas e dois dentistas da mesma clínica, incluindo listagens e acesso por identificador a agenda, paciente e notas. A base de autorização está no [PR #4](https://github.com/ZagoXD/modoclinica/pull/4).

- **Branch** `feature/od1-05-tenant-autorizacao` · **Depende de** OD1-03.
- **Definição.** Criar o modelo inicial de organizações, usuários e políticas.
- **Objetivo.** Impedir acesso entre clínicas e entre dentistas desde o primeiro módulo.
- **Escopo.** Vínculo de usuário a uma clínica, conta de operação separada, escopo de dentista, isolamento, eventos básicos de auditoria e utilitários de teste.
- **Arquitetura.** Escopo resolvido no servidor, políticas deny-by-default por operação, relacionamentos protegidos no banco quando aplicável e trilha com escopo, ator e horário.
- **Critérios de aceite.** Fixtures com dois tenants e dois dentistas no mesmo tenant; responder 401 sem sessão, 403 para ação proibida dentro da clínica e 404 para objeto fora do escopo; matriz inicial exercita os três casos.

## Acesso, operação SaaS e interface

### OD1-06 — Login, sessão e encerramento

- **Status:** Done no backend com dois tenants. Login, renovação, encerramento e segundo fator administrativo testados. A interface permanece na frente de frontend.

- **Branch** `feature/od1-06-login-sessao` · **Depende de** OD1-05, OD1-11.
- **Definição.** Implementar o acesso autenticado para clínica e operação.
- **Objetivo.** Dar acesso seguro aos usuários nominativos revogando sessões quando necessário.
- **Escopo.** Login, logout, expiração, renovação, conta atual, desativação, rotas protegidas e W02 de acesso.
- **Arquitetura.** ASP.NET Core Identity ou mecanismo equivalente da stack, cookie HttpOnly com proteção CSRF quando aplicável, escopo de origem e sessão revogável no servidor.
- **Critérios de aceite.** Credencial válida abre o contexto correto; erro é neutro; sessões expiradas e revogadas são rejeitadas; conta desativada perde sessões ativas, e o painel bloqueia acesso anônimo.

### OD1-07 — Convites e recuperação por e-mail

- **Status:** Done no backend. Convite administrativo e redefinição com sessão revogada e uso único passaram pelo Mailpit. As telas ficam na frente de frontend.

- **Branch** `feature/od1-07-convite-recuperacao` · **Depende de** OD1-04, OD1-06.
- **Definição.** Entregar os fluxos de ativação e redefinição por link.
- **Objetivo.** Permitir entrar com credencial própria e recuperar senha pelo endereço cadastrado.
- **Escopo.** Convites, reemissão, caixa de e-mail local, F10 e telas W02 de recuperação; confirmação de alteração.
- **Arquitetura.** Porta de e-mail transacional com Mailpit local. Token de recuperação com hash, consumo atômico, uso único e validade de 30 minutos; origem do link configurada no servidor.
- **Critérios de aceite.** Link aparece na caixa local do endereço correto; e-mail desconhecido tem resposta neutra; token expirado, usado ou substituído falha; abrir link não o consome; redefinir revoga sessões e preserva MFA.

### OD1-08 — MFA administrativo e recuperação protegida

- **Status:** Done no backend. Desafio obrigatório, inscrição TOTP e código de recuperação de uso único foram testados por HTTP. A interface permanece na frente de frontend.

- **Branch** `feature/od1-08-mfa-administrativo` · **Depende de** OD1-06, OD1-07.
- **Definição.** Implementar o segundo fator dos papéis administrativos.
- **Objetivo.** Preservar a segurança da conta administrativa mesmo após perda de senha ou de fator.
- **Escopo.** Configuração e desafio MFA de administrador e operador, códigos ou mecanismo de recuperação e trilha administrativa.
- **Arquitetura.** Políticas ASP.NET Core por nível de autenticação. Fator e recuperação em fluxos próprios, sessões e recuperação protegidas por uso único e auditoria.
- **Critérios de aceite.** Ações administrativas exigem MFA verificado. Recuperar senha mantém a exigência. Perda do fator passa pelo meio de recuperação definido. Testar desafio expirado e tentativa de reutilização de código de recuperação, com trilha sem segredo.

### OD1-09 — Planos e assinatura simulada

- **Status:** Done no backend. Catálogo, carência, suspensão, reativação, idempotência e limites nas mutações estão no contrato HTTP. A apresentação no painel fica na frente de frontend.

- **Branch** `feature/od1-09-planos-simulados` · **Depende de** OD1-05, OD1-06, OD1-11.
- **Definição.** Modelar plano, limites e ciclo de assinatura local.
- **Objetivo.** Testar direitos comerciais sem expor checkout ou depender de pagamentos.
- **Escopo.** Solo R$ 79, Clínica R$ 149, limites do plano, estado ativo, carência, suspensão, reativação, avisos locais e histórico do simulador; resumo W07.
- **Arquitetura.** Um cadastro de planos serve API e UI; eventos simulados idempotentes e ordenáveis, com relógio controlável. Direitos validados no servidor.
- **Critérios de aceite.** Contagens consideram registros ativos; testes cobrem limite de dentista, unidade e login, avisos nos dias acordados, leitura a partir do 8º dia, exportação autorizada e reativação. Eventos repetidos ou antigos não revertem estado. Nenhuma rota ou CTA inicia checkout.

### OD1-10 — Provisionamento e gestão de acessos

- **Status:** Done no backend. Provisionamento, convite do primeiro administrador, gestão de acessos e concessão de notas validados. OD1-14 inclui o convite vinculado a um dentista. As telas ficam na frente de frontend.

- **Branch** `feature/od1-10-provisionamento-acessos` · **Depende de** OD1-07, OD1-08, OD1-09.
- **Definição.** Implementar a operação de clínicas de teste e os convites da equipe.
- **Objetivo.** Permitir criar uma clínica, ativar o primeiro administrador e governar o acesso de recepção e dentistas.
- **Escopo.** Operação W07 para provisionar clínica e administrar estado simulado, usuários da clínica, convite de recepção e recuperação auditada. Vínculo com cadastro de dentista entra em OD1-14.
- **Arquitetura.** Operações administrativas separadas do painel clínico, convites nominativos, validação de permissões e limite de logins com consistência concorrente.
- **Critérios de aceite.** Operador provisiona Solo e Clínica; administrador aceita o primeiro convite local; convite inválido ou duplicado falha; desativação revoga sessões; último administrador não pode ser removido pelo fluxo normal.

### OD1-11 — Componentes visuais e navegação

- **Branch** `feature/od1-11-componentes-navegacao` · **Depende de** OD1-01 e OD1-03.
- **Definição.** Criar a base visual e de navegação para o redesenho aprovado.
- **Objetivo.** Garantir consistência e comportamento acessível de todas as telas novas.
- **Escopo.** Componentes de formulário, botão, tabela, painel, modal, alerta, skeleton, spinner e estados de tela; estrutura pública, clínica e operação.
- **Arquitetura.** Next.js/TypeScript com componentes e estilos compartilhados, layout adaptável, foco e rótulos centralizados nos padrões de UI. O site e o painel consomem a API C# em `/api/v1` pelo proxy do frontend na mesma origem. O cliente segue o OpenAPI e o [guia de integração](../backend-dotnet/README.md#integração-com-o-painel-10), incluindo UUIDs, JSON em camelCase, sessão por cookie HttpOnly e o cabeçalho `X-Odonto-Request: 1` nas requisições de escrita.
- **Critérios de aceite.** Exemplos públicos e autenticados demonstram carregamento, envio, sucesso, vazio e erro; teclado e foco funcionam; a 360, 768 e 1440 px textos longos não cortam botões nem ampliam o layout. Os fluxos principais do site e do painel passam no navegador com o frontend conectado à stack C# e o Django desligado. A regressão ponta a ponta é registrada na OD1-25.

### OD1-12 — Site comercial e captura de interesse

- **Status:** Done no backend. Catálogo público de planos, protocolo opaco de interesse, contato protegido e lista restrita à operação. O site e o formulário visual ficam na frente de frontend.

- **Branch** `feature/od1-12-site-comercial` · **Depende de** OD1-09, OD1-10, OD1-11.
- **Definição.** Implementar o site principal e o fluxo local de interesse.
- **Objetivo.** Permitir entender o produto, comparar os planos e acessar o painel.
- **Escopo.** W01, início, recursos, planos, FAQ, contato, termos, privacidade, login e formulário de interesse. Operador consulta os interesses locais.
- **Arquitetura.** Next.js com conteúdo comercial e preços da configuração de planos; endpoint de interesse separado da API clínica, persistência mínima e protocolo opaco.
- **Critérios de aceite.** Visita informa e permite comparar os planos; formulário valida campos e limita abuso; submissão confirma localmente e aparece na operação; o site mantém checkout indisponível.

## Configuração e prontidão clínica

### OD1-13 — Configurações, unidades e expediente

- **Status:** Backend validado em PostgreSQL limpo, incluindo limite de unidade, isolamento de clínica, validação do expediente e exceções. A tela W06 e o efeito das exceções na disponibilidade são validados nas entregas consumidoras.

- **Branch** `feature/od1-13-clinica-unidades` · **Depende de** OD1-05, OD1-09, OD1-11.
- **Definição.** Operacionalizar dados da organização e das unidades.
- **Objetivo.** Definir onde e quando a clínica pode atender.
- **Escopo.** Endereço principal distinto dos endereços das unidades, contatos, instruções, regras de agenda, fuso, unidades, expediente semanal, exceções, fechamento e desativação.
- **Arquitetura.** Configurações clínicas e calendário base como dados do tenant. Validação de intervalo, regras de desativação e preservação dos vínculos existentes.
- **Critérios de aceite.** Apenas administrador altera; unidade fechada ou inativa deixa de compor novas reservas; exceção prevalece sobre expediente semanal; histórico mantém unidade referenciada. A tela usa o padrão W06.

### OD1-14 — Equipe, especialidades e login opcional

- **Status:** Done no backend. Rascunho, ativação com CRO e unidade, agenda semanal, limite de login e convite vinculado passaram no contrato HTTP. A sessão e o escopo do dentista também foram verificados em OD1-24. A interface fica na frente de frontend.

- **Branch** `feature/od1-14-equipe-dentistas` · **Depende de** OD1-10, OD1-13.
- **Definição.** Cadastrar profissionais e organizar sua agenda de trabalho.
- **Objetivo.** Permitir que a recepção agende para dentistas que não usam o painel.
- **Escopo.** Dentista em rascunho, ativo ou inativo, CRO principal com número e UF, especialidades, contato, unidade/sala, agenda semanal, grade e convite opcional.
- **Arquitetura.** Cadastro separado da identidade de login, com unicidade de CRO normalizado por clínica e UF. Validação local de cadastro e consulta CFO disponível para conferência manual. A API aplica vínculos, estados e limites.
- **Critérios de aceite.** CL-01. Ativação exige CRO completo e unidade ativa. Dentista sem expediente não oferece horários. Criar sem login, convidar opcionalmente, testar isolamento e preservar histórico ao inativar.

### OD1-15 — Catálogo clínico e convênios

- **Status:** Done no backend. Operadora, plano, procedimento, elegibilidade, inativação e isolamento aprovados no contrato HTTP. O catálogo visual fica na frente de frontend.

- **Branch** `feature/od1-15-catalogo-convenios` · **Depende de** OD1-13, OD1-14.
- **Definição.** Entregar o catálogo configurável de cada clínica.
- **Objetivo.** Definir o que a clínica oferece e quem pode executar cada procedimento.
- **Escopo.** Operadoras e planos da clínica com nome, código interno opcional e estado. Procedimentos com preço-base, duração, margens, orientações, especialidade e lista de profissionais elegíveis.
- **Arquitetura.** Catálogo paginado com vínculos por tenant e políticas distintas de leitura e escrita. Inativação de operadora torna o plano indisponível para novas operações. Código de procedimento é único por clínica.
- **Critérios de aceite.** CL-04 e CL-05 na parte de catálogo. Administrador gerencia e recepção consulta. Testar estado do plano e da operadora, profissional dentro e fora da lista de elegibilidade, histórico e isolamento.

### OD1-16 — Paciente, responsável e notas

- **Status:** Done no backend. CPF opcional/normalizado e duplicidade, telefone compartilhado, responsável de menor, notas, cartão de convênio protegido e isolamento entre clínicas foram exercitados. O histórico e a interface ficam nos módulos consumidores.

- **Branch** `feature/od1-16-pacientes-responsaveis-notas` · **Depende de** OD1-14, OD1-15.
- **Definição.** Criar o cadastro de pacientes no escopo do dentista.
- **Objetivo.** Organizar dados e responsáveis sem misturar atendimentos de profissionais diferentes.
- **Escopo.** Busca e cadastro por dentista, rascunho, ativação e inativação, faixa etária, nascimento quando aplicável, contato, responsável legal, CPF opcional, plano habitual, carteirinha opcional, notas e adendos no W05. Conectar histórico em OD1-20.
- **Arquitetura.** CPF normalizado e unicidade no par clínica/dentista. Telefone compartilhado gera alerta. A API valida a prontidão do cadastro, o escopo de busca, o acesso a notas e a exposição dos identificadores.
- **Critérios de aceite.** CL-02, CL-03 e CL-04. Cobrir adulto sem CPF, menor com e sem responsável, faixa pendente, CPF duplicado e telefone familiar. Testar recepção sem concessão de notas, carteirinha mascarada e seleção somente de paciente ativo do dentista.

### OD1-17 — Tabelas e cálculo de preço

- **Status:** Done no backend. Cotação particular, tarifa de convênio ausente, tarifa zero explícita, duração alternativa e unicidade concorrente da tarifa estão no contrato. A apresentação da cotação fica na frente de frontend.

- **Branch** `feature/od1-17-tabelas-precos` · **Depende de** OD1-15.
- **Definição.** Implementar tabelas e uma cotação determinística por procedimento.
- **Objetivo.** Exibir preço e duração aplicáveis antes da confirmação da reserva.
- **Escopo.** Tabelas de clínica, unidade, dentista e plano, com valor em BRL, duração opcional e cotação segundo a modalidade da consulta.
- **Arquitetura.** Particular usa dentista → unidade → clínica → preço-base. Convênio exige linha ativa do plano. Validar tipos de escopo, unicidade de tarifa ativa e valores com decimal e duas casas. Cálculo de duração compartilhado com a disponibilidade.
- **Critérios de aceite.** CL-05 e CL-06. Exercitar precedência, tarifa inativa, plano ausente, zero explícito, escopo inválido, duração alternativa e bloqueio de Convênio sem tarifa. Exibir valor e origem. Congelamento da cotação entra em OD1-19.

## Atendimento

### OD1-18 — Disponibilidade e bloqueios

- **Status:** Done no backend. A disponibilidade usa expediente semanal e exceções, elegibilidade, margens, grade do dentista e bloqueios. O teste HTTP verifica a remoção e a reabertura do horário. OD1-19 verifica a exclusão concorrente da reserva.

- **Branch** `feature/od1-18-disponibilidade-bloqueios` · **Depende de** OD1-13, OD1-14, OD1-17.
- **Definição.** Implementar as regras reutilizadas para sugerir e validar horários.
- **Objetivo.** Fazer a recepção confiar nos horários apresentados.
- **Escopo.** Expediente, exceções, dia/fuso, vínculo, elegibilidade, duração, margens, consultas ativas, bloqueios futuros e alternativos de horário.
- **Arquitetura.** Definir nesta tarefa a leitura dos intervalos de consultas ativas e exercitá-la com fixtures no PostgreSQL. O serviço de domínio é reutilizado pela escrita transacional de OD1-19. Usar relógio controlável em testes; administração atua na clínica e dentista no próprio escopo.
- **Critérios de aceite.** Retorna horários coerentes com expediente e margens nos limites do dia; bloqueio respeita unidade ou ausência global; ação do dentista rejeita período já ocupado; horários incompatíveis são recusados.

### OD1-19 — Agenda e criação transacional

- **Status:** Done no backend. A criação revalida a cotação, guarda as condições, aplica isolamento e devolve alternativas ao detectar conflito. Duas requisições HTTP simultâneas produziram uma reserva e um conflito. O calendário visual fica na frente de frontend.

- **Branch** `feature/od1-19-agenda-reserva` · **Depende de** OD1-16, OD1-17, OD1-18.
- **Definição.** Entregar calendário e criação de consulta ponta a ponta.
- **Objetivo.** Reservar um horário com preço, duração e segurança em concorrência.
- **Escopo.** W04 com calendário, filtros, paciente ativo do dentista, unidade, procedimento, origem, seleção explícita Particular/Convênio, preço e duração antes do envio e retorno acionável em conflito.
- **Arquitetura.** Exclusividade dos intervalos ativos no PostgreSQL por clínica e profissional, inclusive entre unidades. Validar reserva e cotação na transação. Persistir modalidade, referência e nome histórico do plano, moeda, valor, duração e origem, sem carteirinha.
- **Critérios de aceite.** CL-04 a CL-07 no agendamento. Duas requisições simultâneas produzem uma reserva. Cotação alterada exige reconfirmação. Convênio sem tarifa exige ajuste ou seleção explícita de Particular. Erro conserva formulário e filtros.

### OD1-20 — Ciclo da consulta e histórico

- **Status:** Done no backend. Confirmar, validar início para falta, cancelar com motivo, restaurar, preservar horário em conflito e manter a tarifa original ao mover somente o horário foram exercitados. A tela de histórico fica na frente de frontend.

- **Branch** `feature/od1-20-ciclo-consulta-historico` · **Depende de** OD1-19.
- **Definição.** Entregar as ações após o primeiro agendamento.
- **Objetivo.** Preservar estado e histórico em uma operação previsível e auditável.
- **Escopo.** Detalhe, edição, confirmação, cancelamento, remarcação, conclusão, falta e correção auditada, com linha do tempo no W04 e histórico no W05.
- **Arquitetura.** Máquina de estados de domínio, autorização por ação e atualização transacional. Remarcação revalida horário e troca a reserva em uma única operação.
- **Critérios de aceite.** CL-07 no ciclo e histórico. Remarcar data/hora mantém preço e duração registrados quando o contexto segue elegível. Mudar contexto exige nova cotação e confirmação. Falha preserva a reserva original. Falta/conclusão exigem início previsto. Cancelamento e correção exigem motivo. O histórico registra autor, transição e condições anteriores/novas quando houver mudança.

### OD1-21 — Visão geral, onboarding e notificações

- **Status:** Done no backend. Indicadores, checklist, estado de cobrança e notificações por destinatário estão disponíveis na API. O contrato HTTP cobre métricas, evento de consulta e confirmação de leitura. O painel visual fica na frente de frontend.

- **Branch** `feature/od1-21-painel-notificacoes` · **Depende de** OD1-10, OD1-20.
- **Definição.** Fechar a página inicial do painel e os alertas internos.
- **Objetivo.** Mostrar à clínica o trabalho do dia e o que falta configurar.
- **Escopo.** W03 com métricas, agenda do dia, checklist de configuração, estados comerciais, avisos e leitura de notificações.
- **Arquitetura.** Consultas agregadas e rápidas por tenant e dentista. Notificações internas com destinatário e autorização explícitos, separadas da entrega de e-mail.
- **Critérios de aceite.** Dentista vê métricas próprias; painel em carência ou suspensão orienta o usuário; checklist avança com a configuração; leitura de alerta não altera métricas ou dados de outro usuário.

## Governança e fechamento

### OD1-22 — Auditoria, direitos e suporte limitado

- **Status:** Done no backend. Protocolo, verificação, exportação temporária de uso único, trilha e concessão/revogação de suporte passaram no teste HTTP. A destinação efetiva de dados reais depende da política de retenção aprovada antes do uso real. As telas ficam na frente de frontend.

- **Branch** `feature/od1-22-auditoria-privacidade-suporte` · **Depende de** OD1-10, OD1-20.
- **Definição.** Completar as áreas de auditoria, privacidade e suporte.
- **Objetivo.** Dar à clínica meios de tratar solicitações e controlar o acesso temporário.
- **Escopo.** F09 e W07, trilhas consultáveis, protocolo, exportação temporária, correção e destinação segundo política de retenção, autorização e revogação de suporte.
- **Arquitetura.** Exportações restritas ao escopo autorizado e com prazo; suporte por ticket, duração máxima de quatro horas e metadados. Registrar evidência mínima para cada operação.
- **Critérios de aceite.** Simular pedido abrangendo paciente em dois dentistas sem expor outras pessoas; expiração encerra acesso da exportação e do suporte; operador não alcança notas ou exportações; auditoria registra autor e resultado.

### OD1-23 — Operação local, desempenho e recuperação

- **Status:** Ensaio local concluído. Registro sanitizado por rota, carga de 30 usuários e restauração em instância limpa validados. A evidência de alertas e a validação de recuperação na infraestrutura de produção seguem pendentes. Métricas e procedimento estão no [guia de operação local](../backend-dotnet/OPERACAO-LOCAL.md).

- **Branch** `chore/od1-23-operacao-instrumentacao` · **Depende de** OD1-20, OD1-22.
- **Definição.** Preparar o ensaio de operação e recuperação do ambiente local.
- **Objetivo.** Verificar que o sistema pode ser diagnosticado, medido e restaurado.
- **Escopo.** Health checks, métricas, alertas/diagnóstico local, logs sanitizados, execução de carga, backup protegido, restauração e runbook.
- **Arquitetura.** Instrumentação com correlação e configuração local. Dataset sintético, consultas paginadas e indicadores medidos fora de provedores externos.
- **Critérios de aceite.** Medir p95 do piloto na carga aprovada e publicar resultados; restaurar banco em instância limpa preserva integridade e segregação; exercício mede RPO/RTO e comprova que logs e alertas não expõem dados clínicos.

### OD1-24 — Verificação ASVS e LGPD da 1.0

- **Status:** Backend local validado nos cenários registrados na [evidência de segurança](../backend-dotnet/SEGURANCA-LOCAL.md). A verificação integral inclui o frontend e a configuração de hospedagem.

- **Branch** `test/od1-24-verificacao-asvs-lgpd` · **Depende de** OD1-07, OD1-08, OD1-12, OD1-21, OD1-22, OD1-23.
- **Definição.** Consolidar a verificação de segurança e privacidade do alvo C#/Next.js.
- **Objetivo.** Demonstrar os controles aprovados com evidências da versão.
- **Escopo.** Matriz de ASVS N2 e controles N3 selecionados, inventário e fluxo LGPD, dependências, segredos, sessão, MFA, escopo e simulação de incidente.
- **Arquitetura.** CI para verificações automatizáveis, evidências manuais sanitizadas e rastreabilidade por commit. Dados reais e validação de fornecedores para produção seguem seus próprios critérios aprovados.
- **Critérios de aceite.** Controles aplicáveis têm resultado e evidência; casos sem aplicação são justificados; falhas bloqueantes são resolvidas; exercício de incidente, pedido de titular, sessão revogada e segregação por escopo estão registrados.

### OD1-25 — Regressão ponta a ponta e gate da 1.0

- **Status:** Backend local validado. A inicialização padrão usa ASP.NET Core, e o CI executa os contratos HTTP C# e Django em PostgreSQL quando a mudança afeta a área correspondente. O aceite no navegador continua pendente.

- **Branch** `test/od1-25-aceite-ci-1-0` · **Depende de** OD1-02, OD1-12, OD1-21, OD1-23, OD1-24.
- **Definição.** Executar a validação final integrada da 1.0.
- **Objetivo.** Tornar o fechamento reproduzível no ambiente local e impedir merges com regressão.
- **Escopo.** F01–F10, W01–W07, CL-01–CL-07, contrato Django/C#, casos de concorrência, testes de browser, acessibilidade e viewport, instalação limpa, workflow final e proteção de main.
- **Arquitetura.** Camadas de testes unitários, integração PostgreSQL, contrato e navegador no GitHub Actions. Status obrigatórios no GitHub sem credenciais externas; validar proteção com tentativa controlada de falha.
- **Critérios de aceite.** Todos os checks do alvo passam: formatação, lint, build, unitários, integração, E2E e segurança. PR controlado com check vermelho não pode integrar. Compose limpo reproduz o roteiro, e a matriz liga requisitos, testes e evidências.

## Rastreabilidade

| Origem | Tarefas |
|---|---|
| F01 comercial, W01 | OD1-09, OD1-12 |
| F02 ativação e acesso, F04 equipe e acesso, F10 recuperação, W02 | OD1-04 a OD1-08, OD1-10, OD1-14 |
| F03 configuração, W06 | OD1-13 a OD1-15, OD1-17, OD1-21 |
| F05 pacientes, W05 | OD1-16, OD1-20 |
| F06 reserva, F07 atendimento, W04 | OD1-17 a OD1-20 |
| CL-01 a CL-07, regras de dentista, paciente, convênio e tarifa | OD1-14 a OD1-20, OD1-24, OD1-25 |
| F08 plano e operação, W07 | OD1-09, OD1-10 |
| F09 privacidade e suporte, W07 | OD1-05, OD1-22 a OD1-24 |
| W03 visão geral e padrões comuns dos wireframes | OD1-11, OD1-21, OD1-25 |
| RF-01–04 comercial e contratação | OD1-09, OD1-10, OD1-12 |
| RF-05–06 identidade e isolamento | OD1-05 a OD1-10, OD1-14, OD1-24 |
| RF-07–09 clínica, unidades e equipe | OD1-13, OD1-14, OD1-18 |
| RF-10–14 cadastro, catálogo e preços | OD1-15 a OD1-17, OD1-20 |
| RF-15–19 agenda, ciclo e avisos | OD1-18 a OD1-21 |
| RF-20–21 auditoria e privacidade | OD1-05, OD1-22 a OD1-24 |
| RF-32 redesenho | OD1-11, OD1-12 e tarefas de tela OD1-06 a OD1-22 conforme o fluxo |
| RNF-01–05 isolamento, acesso, sessão, dados e consistência | OD1-05 a OD1-08, OD1-18 a OD1-20, OD1-22 a OD1-25 |
| RNF-06–11 desempenho, operação, UX, localização e manutenção | OD1-03, OD1-04, OD1-11, OD1-13, OD1-17, OD1-19, OD1-23, OD1-25 |
| RNF-12 e RNF-14, parcelas da 1.0 | Proteção das rotas públicas em OD1-06/07/12/24. Reenvios e falha de mensageria local em OD1-07/23/25. Publicação por domínio, provedores externos e IA ficam nas versões próprias. |
| RNF-13 compatibilidade com legado | OD1-02, OD1-25 |
| RNF-15–16 segurança e usabilidade | OD1-11, OD1-22 a OD1-25 |
| CI e definição de pronto | OD1-01, OD1-03, OD1-23 a OD1-25 |

### Pontos para revisar no backlog

- A configuração do MFA tem uma tarefa própria, separada da recuperação por e-mail.
- O PR que cria o cadastro de pacientes deixa a leitura do histórico de consultas para o PR do ciclo da agenda.
- Os controles LGPD e ASVS aplicáveis integram os PRs de cada recurso. A tarefa final de segurança reúne evidências e valida cenários que cruzam módulos.
- A ordem numérica identifica as tarefas. As dependências e o tamanho da mudança determinam a ordem de integração dos PRs.
