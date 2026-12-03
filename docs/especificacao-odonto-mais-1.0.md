# OdontoMais — especificação funcional e técnica 1.0

A 1.0 fecha a operação local do site principal e do painel clínico, com API ASP.NET Core em C#, PostgreSQL, frontend Next.js redesenhado e CI obrigatório nos PRs. O [levantamento do produto](levantamento-odonto-mais.md) fundamenta a decisão. Em caso de divergência sobre lançamento e cobrança, vale esta especificação. Os wireframes, os contratos dos fluxos e as referências de [LGPD](lgpd-odonto-mais.md) e [ASVS 5.0.0](asvs-5-odonto-mais.md) foram aprovados pelo responsável pelo produto. A equipe deverá demonstrar os controles aplicáveis na validação.

## 1. Limites e decisões

| Tema | Decisão de implementação |
|---|---|
| Ambiente | Docker Compose e dados sintéticos. Provedor de hospedagem, domínio de produção e deploy público serão definidos para o lançamento comercial. |
| Backend | ASP.NET Core .NET 10 LTS como monólito modular, com PostgreSQL. Módulos de identidade/clínicas, equipe/unidades, pacientes, catálogo, agenda, notificações, operação da plataforma e assinatura simulada. |
| Legado | O Django serve como referência para contrato e regras operacionais. Iniciar C# com banco limpo e seeds próprios. Sem ETL, conversão de senha ou migração de dados reais. O legado continua disponível durante a reconstrução para comparação de comportamento. |
| Site principal | Apresenta produto, recursos, planos, FAQ, contato e login. A chamada comercial usa “Tenho interesse” e registra um interesse local; ela não gera cobrança nem provisiona usuário. |
| Assinaturas | Solo por R$ 79/mês e Clínica por R$ 149/mês, com limites já definidos. Usar simulador server-side e contas locais pré-provisionadas. Checkout indisponível, nenhuma rota recebe cartão, Pix ou pagamento, e o código da 1.0 não requer credenciais Mercado Pago. A integração de assinaturas é candidata à 2.0 e passa por decisão e teste próprios. |
| Agendamento | Realizado no painel pela clínica, inclusive quando o paciente entra em contato por telefone, presencialmente ou via WhatsApp fora do sistema. O painel registra a origem quando informada. |
| Dados clínicos | Perfis operacionais de paciente, responsáveis, notas internas e histórico de agenda. Prontuário, odontograma, anexos clínicos, domínio próprio, mensageria Twilio e IA são entregas posteriores. |

## 2. Fluxos e rotas

| Fluxo | Entradas e percurso | Resultado e exceção |
|---|---|---|
| F01 Comercial | Visitante abre /, consulta recursos e /planos e, opcionalmente, envia interesse com nome, clínica e contato em /interesse. | Confirmação local com protocolo opaco. Validação por campo e limite de submissões. A CTA de acesso leva a /login. |
| F02 Ativar e entrar | Operador de plataforma provisiona clínica e administrador fictícios no fluxo local. Administrador aceita convite por caixa de e-mail local. Usuário entra em /login e segue para /app. | Convite expira e pode ser reemitido. Recuperação usa o mesmo ambiente local. Erro de login ou de recuperação evita revelar se a conta existe. |
| F03 Configurar clínica | Administrador abre Configurações, inclui unidade e expediente; em Equipe cria dentista, vincula a unidade e atribui horários; em Catálogo cria procedimento e elegibilidade. | Checklist do painel mostra a próxima configuração faltante. Uma clínica ativa sem expediente ou profissional válido continua acessível sem oferecer horários. |
| F04 Equipe e acesso | Administrador decide se um dentista recém-cadastrado terá login. Quando necessário, envia convite com vínculo do dentista. Operadores de recepção são convidados separadamente. | API valida limite de logins, vínculo e clínica. Papel incompatível ou vínculo inválido impede o convite. Desativação revoga as sessões. |
| F05 Cadastrar paciente | Recepção escolhe dentista e busca pelo nome, CPF ou telefone. Se necessário, cadastra e associa responsável e convênio. | Mesmo CPF no dentista leva ao cadastro existente, quando autorizado. Telefone compartilhado gera alerta e permite sim confirmar. Cadastros independentes de dentistas diferentes não compartilham notas. |
| F06 Agendar | Em Agenda, informa dentista, unidade, procedimento, paciente e horário. Preço e duração efetivos aparecem antes do envio. API valida permissão, disponibilidade e condições da consulta em transação. | Cria consulta e atualiza calendário. Conflito devolve erro de domínio e opções disponíveis, com dados do formulário preservados. Alteração de regra de preço ou duração exige confirmação atualizada. |
| F07 Operar atendimento | No detalhe, operador autorizado confirma, remarca, cancela, conclui ou marca falta. O dentista pode concluir e marcar falta nas próprias consultas conforme matriz. | Alteração de estado registra autor, instante e motivo quando exigido. Remarcação com conflito mantém a consulta anterior. |
| F08 Simular assinatura | Operador acessa /operacao/clinicas e simula troca de plano, carência, suspensão ou reativação. O administrador vê o resumo em /app/configuracoes/plano. | Plano e estado são auditados. Suspensão bloqueia mutações operacionais na API, mantém leitura autorizada e exportação administrativa. Não há link ou sessão de checkout. |
| F09 Privacidade e suporte | Administrador trata protocolo em /app/configuracoes/privacidade, verifica escopo do paciente, executa ação autorizada e registra resultado. | Exportação é temporária e auditada. Operador da plataforma atua em metadados e só recebe acesso diagnóstico limitado sob autorização temporária registrada. |
| F10 Recuperar acesso | Usuário informa o e-mail em /recuperar-acesso, abre o link recebido no endereço cadastrado e define a nova senha em /redefinir-senha. | Pedido confirmado com mensagem neutra. Após redefinir, as sessões existentes são revogadas e o usuário retorna ao login. Link expirado ou já usado oferece novo pedido. |

### Recuperação por e-mail

1. Aceitar o pedido de recuperação com resposta neutra para contas existentes, desconhecidas ou inativas. Enfileirar a entrega de modo a reduzir diferenças de tempo entre as respostas. Limitar pedidos por conta e origem sem bloquear o login normal.
2. Enviar somente ao e-mail cadastrado e elegível. Gerar token opaco, de uso único, com validade inicial de **30 minutos**. Armazenar somente seu hash no registro de recuperação, invalidar o token anterior ao emitir outro e consumir o novo token na mesma transação que altera a senha. O link usa a origem configurada do painel. Abrir o link apenas exibe o formulário, e o envio bem-sucedido da nova senha é que consome o token.
3. Revogar sessões existentes após a redefinição, enviar aviso de senha alterada e pedir novo login. A recuperação de senha preserva a exigência de MFA e segue o fluxo próprio de recuperação de MFA quando necessário. Guardar trilha de solicitação e desfecho sem registrar senha, token ou link.
4. **Local e CI:** usar Mailpit no Compose para capturar convites, links e avisos. Manter SMTP na rede interna do Compose e a interface acessível apenas no host local. Os testes end-to-end confirmam que o e-mail chegou pelo Mailpit e abrem o link, sem entrega a endereços reais.
5. **Produção:** usar Resend para os mesmos e-mails transacionais. Antes da ativação pública, verificar o domínio remetente, configurar segredos no servidor, registrar o fornecedor no inventário de tratamento e testar envio, entrega e falha com caixas de homologação. Usar remetente do OdontoMais para identidade e convites, independentemente do domínio público opcional da clínica.

Referências para recuperação, caixa local e verificação do remetente. [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) · [Mailpit no Docker](https://mailpit.axllent.org/docs/install/docker/) · [Domínios no Resend](https://resend.com/docs/dashboard/domains/introduction)

### Fluxograma de ativação e operação

```mermaid
flowchart TD
    A["Site principal: produto, planos e contato"] --> B{"O que a pessoa quer fazer?"}
    B -->|"Tenho interesse"| C["Registrar interesse no ambiente local"]
    B -->|"Acessar"| D["Login"]
    C --> E["Operador provisiona clínica de teste"]
    E --> F["Administrador aceita o convite na caixa local"]
    F --> D
    D --> G{"Usuário ativo e associado à clínica?"}
    G -->|"Não"| H["Mostrar erro acionável ou recuperação de acesso"]
    H --> D
    G -->|"Sim"| I{"Assinatura simulada"}
    I -->|"Suspensa"| J["Painel em leitura; exportação para administrador"]
    I -->|"Ativa ou em carência"| K["Painel com navegação por papel"]
    K --> L["Configurar unidade, dentista, expediente e procedimento"]
    L --> M["Selecionar ou cadastrar paciente do dentista"]
    M --> N["Consultar horário, duração e preço"]
    N --> O{"Reserva revalidada no PostgreSQL?"}
    O -->|"Não"| P["Manter formulário e mostrar novo horário ou preço"]
    P --> N
    O -->|"Sim"| Q["Mostrar consulta na agenda e guardar histórico"]
```

### Fluxograma de consulta

```mermaid
flowchart LR
    A["Criar: agendada"] --> B["Confirmada"]
    A --> C["Cancelada"]
    B --> C
    A --> D["Concluída"]
    B --> D
    A --> E["Falta registrada"]
    B --> E
    A --> R{"Remarcar: novo horário livre?"}
    B --> R
    R -->|"Sim"| A
    R -->|"Não: manter estado e horário"| K["Voltar ao detalhe"]
    C --> X["Correção administrativa com motivo"]
    D --> X
    E --> X
    X -->|"Restauração revalidada"| A
```

Conclusão e falta só ficam disponíveis a partir do início previsto. Cancelamento exige motivo. Restaurar por correção excepcional exige validar conflito e voltar a Agendada. Origem, autor, motivo e transição ficam no histórico.

## 3. Navegação e critérios de UX

- **Site principal:** início, planos, interesse, login, privacidade e termos. Conteúdo comercial de preços se refere ao SaaS. Exibir mensagem de acesso de teste e desabilitar qualquer ação que sugira pagamento imediato.
- **Painel:** visão geral, agenda, pacientes, equipe, catálogo e configurações. Unidades ficam em Configurações; responsáveis, notas e histórico ficam no perfil do paciente; horários e vínculos ficam no perfil do dentista. Planos, usuários, auditoria e privacidade ficam em Configurações conforme direito de acesso.
- **Operação da plataforma:** entrada autenticada própria, listagem de clínicas de teste, provisionamento, contratos simulados, acesso de suporte auditado e revisão dos interesses locais. A navegação é distinta da área clínica.
- **Padrões:** manter filtros da agenda e pesquisa de pacientes durante navegação de ida e volta; informar campos obrigatórios e erros junto ao campo; retornar foco ao acionador após fechar modal; usar skeleton de dimensão estável, spinner localizado na atualização e feedback de gravação. Restringir ações enquanto o envio estiver em andamento. Manter botão de tentar novamente nos erros recuperáveis.
- **Responsivo:** testar a 360, 768 e 1440 px com nomes longos, alto contraste, zoom e teclado. Em telas estreitas, agenda também oferece lista cronológica, menus agrupam ações e tabelas não empurram o layout. Conteúdo normal não depende de rolagem horizontal para acessar ações.
- **Referência de layout:** [wireframes do site, do painel e da operação](wireframes-odonto-mais-1.0.md).

## 4. Matriz de permissões

**P** público. **A** administrador da clínica. **R** recepção. **D** dentista com login. **O** operador da plataforma. **Próprio** significa o dentista logado e registros vinculados a ele. **Clínica** significa somente a clínica do usuário. **Cond.** exige permissão explícita, estado ou fluxo descrito. **—** indica acesso negado.

| Ação | P | A | R | D | O |
|---|---|---|---|---|---|
| Ver site, planos, avisos públicos e enviar interesse | Sim | Sim | Sim | Sim | Sim |
| Entrar, alterar senha e encerrar a própria sessão | Fluxo público | Própria | Própria | Própria | Própria |
| Ver painel e métricas | — | Clínica | Clínica | Próprio | — |
| Ler dados institucionais e expediente | — | Clínica | Clínica | Clínica | Metadados |
| Editar dados da clínica, unidade e expediente | — | Clínica | — | — | — |
| Ver equipe, vínculos e disponibilidade | — | Clínica | Clínica | Próprio | — |
| Editar especialidade, dentista, vínculo e agenda semanal | — | Clínica | — | — | — |
| Criar ou remover bloqueios | — | Clínica | — | Próprio, futuro e sem desfazer consulta | — |
| Consultar catálogo, convênios e regras de preço | — | Clínica | Clínica | Itens aplicáveis | — |
| Editar catálogo, elegibilidade e preço | — | Clínica | — | — | — |
| Buscar, cadastrar e editar pacientes e responsáveis | — | Clínica | Clínica | Ler próprios | — |
| Inativar cadastro do paciente e revisar duplicata | — | Clínica | — | — | — |
| Ler e adicionar notas internas | — | Clínica | Cond. por concessão explícita, revogável e auditada | Próprio | — |
| Corrigir nota por adendo com autoria | — | Clínica | Cond. para própria nota se tiver concessão | Próprio, nas próprias notas | — |
| Ver agenda, detalhe e histórico operacional | — | Clínica | Clínica | Próprio | — |
| Criar, editar, confirmar, cancelar ou remarcar consulta | — | Clínica | Clínica | — | — |
| Concluir ou marcar falta | — | Clínica | Clínica | Próprio | — |
| Corrigir estado final com motivo e revalidação | — | Clínica | — | — | — |
| Ler notificações | — | Próprias e avisos autorizados | Próprias e avisos autorizados | Próprias e avisos autorizados | Operacionais de plataforma |
| Gerenciar usuários, enviar/revogar convites e encerrar sessões de terceiros | — | Clínica, com proteção ao último administrador | — | — | Cond. provisionar primeiro A e recuperação auditada |
| Consultar assinatura e motivo da suspensão | — | Clínica | Banner de estado operacional | Banner de estado operacional | Metadados do SaaS |
| Criar clínica, alterar plano e simular cobrança | — | — | — | — | Sim |
| Consultar auditoria de clínica | — | Clínica | — | — | Só auditoria da plataforma |
| Executar exportação ou pedido de titular | — | Clínica, com protocolo e validação | — | — | — |
| Autorizar acesso diagnóstico temporário | — | Clínica | — | — | Recebe autorização limitada |
| Acessar prontuário, notas ou exportação via suporte | — | — | — | — | — |

Regras de implementação e teste:

1. Derivar contexto da sessão e do vínculo, negar por padrão e revalidar escopo, relacionamentos, direito de plano e estado no servidor. Permissão ausente no mesmo tenant retorna 403. Recurso fora do escopo retorna 404 sem revelar existência. Sessão ausente ou expirada retorna 401.
2. Aplicar as restrições a listagem, busca, contagem, filtros, formulários de seleção, detalhe, exportação e ações, incluindo relações aninhadas e tarefas. O profissional de uma consulta deve ser o mesmo do cadastro do paciente. Tratar mudança de dentista como nova vinculação de operação, com cadastros distintos. A recepção não pode conceder a si própria leitura de notas.
3. Conta do dentista é opcional e vinculada a um único cadastro de profissional. Uma pessoa da clínica tem um papel principal no piloto. O administrador solo pode usar seus próprios registros de dentista no papel administrativo. Retirada do último administrador é impedida; recuperação pela operação usa autorização auditada.
4. Bloqueio do dentista só se aplica a períodos futuros. Se já houver consulta conflitante, encaminhar a ajuste da recepção e manter a consulta. Em tenant suspenso, a autorização comum é reduzida à leitura; recuperação de conta, direitos de titulares e exportação autorizada mantêm seus fluxos.
5. Acesso diagnóstico temporário exige ticket, aprovação do administrador, finalidade, duração máxima de 4 horas, revogação e trilha de ações. Exibir somente metadados necessários ao suporte; nunca mostrar notas, exportações ou dados clínicos ao operador.
6. Exercitar usuários A, R e D de duas clínicas, dois dentistas da mesma clínica, operador de plataforma, sessão revogada e clínica suspensa. Testar permissões em API e interface, inclusive a tentativa legítima de alterar um recurso cujo vínculo mudou após a página ser aberta.

## 5. Execução local e contrato com integrações

- O Compose da 1.0 sobe site/painel, API, PostgreSQL e caixa de e-mail de teste. Usar seeds idempotentes com contas Solo e Clínica, administrador, recepção, dois dentistas em uma clínica, outra clínica com dados distintos e estados de cobrança ativo, carência e suspenso. Usar relógio controlável nos testes. Configurar envio e identidade com destinos exclusivamente locais.
- Capturar o contrato Django em ambiente isolado. Classificar operações como preservadas, corrigidas ou intencionalmente substituídas. C# implementa API documentada em OpenAPI e testes independentes de framework. A deduplicação passa a ser por dentista, e as correções de isolamento, concorrência e preço prevalecem sobre o legado.
- O simulador de assinatura passa por um contrato interno de eventos e mantém vigência, estado, limites e trilha. Nos testes reproduz atraso, repetição e inversão de eventos. Controle de estado e privilégios independe da presença de checkout.
- A 2.0 poderá ser ensaiada localmente com dois hostnames, roteamento de publicação, simulação de eventos de assinatura e de mensageria, e validação de reenvios. Homologação real de Mercado Pago, DNS/TLS público e Twilio/Meta é separada e necessária antes do lançamento.
- A 3.0 terá provedor de IA simulado com respostas determinísticas para política de ferramentas, isolamento, custo e handoff. Credenciais de sandbox e serviços reais, quando usados, ficam em homologação sem dados clínicos reais e não são necessários à CI de PR.

## 6. CI obrigatória para PRs

GitHub Actions no evento de pull request para main e verificações equivalentes no push de main. Cada verificação deve ter nome estável, executar inclusive para PRs só de documentação e falhar se uma etapa obrigatória falhar. Vincular os status checks à proteção de main. As verificações usam dados sintéticos, permissões mínimas e não dependem de segredos externos. [GitHub sobre verificações obrigatórias](https://docs.github.com/en/pull-requests/reference/status-checks)

| Check da 1.0 | Evidência exigida |
|---|---|
| Formatação e lint | C# com .editorconfig e dotnet format --verify-no-changes; TS/TSX com Prettier e ESLint. Fixar versões por SDK e lockfiles. O check apenas verifica. [Microsoft sobre dotnet format](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-format) |
| Build | Restaurar dependências de forma reproduzível; compilar API Release, verificar tipos e gerar build de produção do Next.js. Verificar build dos contêineres e configuração Compose para instalação local limpa. |
| Unitários | Regras puras de preço, duração, intervalos, estados de agenda, direitos do plano e adaptação de payloads do frontend. Usar relógio controlado e fixtures sem banco. |
| Integração | Subir PostgreSQL real, aplicar migrações em banco vazio, testar API, autorização e corrida da agenda por requisições concorrentes. Incluir contrato HTTP com fixtures fixas e seed de duas clínicas. [Microsoft sobre testes de integração](https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests?view=aspnetcore-10.0) |
| Ponta a ponta | Navegador automatizado para convite, acesso, recuperação pelo link do Mailpit, criação de dentista sem login, cadastro de paciente, agendamento, remarcação, suspensão simulada e ausência de checkout. Cobrir link vencido, já usado, e-mail desconhecido, conta inativa e revogação de sessão. Guardar relatórios e traces sanitizados quando falhar. |
| Segurança | Verificar dependências e segredos conforme [ASVS](asvs-5-odonto-mais.md). Evidência manual complementa os controles não automatizáveis. |

Enquanto o C# é construído, a CI verifica a base Django/Next.js. Cada módulo migrado traz seus testes próprios. Na entrega 1.0, todos os checks da tabela devem rodar no alvo C#/Next.js. Validar a proteção do GitHub com PR de teste, uma execução verde e uma falha controlada que impeça o merge.

## 7. Definição de pronto da 1.0

1. Uma instalação limpa sobe via Compose e o guia local leva da criação da clínica à consulta concluída usando apenas dados sintéticos.
2. Os fluxos F01 a F10 e a matriz de permissões estão cobertos por testes. Calcular disponibilidade e reservar usam as mesmas regras e uma garantia concorrente persistida.
3. O painel e o site principal correspondem aos wireframes aprovados com os estados de UX e comportamento responsivo descritos. Pacientes, responsáveis e equipe têm navegação explícita.
4. Plano simulado funciona com estados e limites verificados. Checkout, pagamentos e webhooks externos permanecem desabilitados na 1.0.
5. PRs exigem as verificações da seção 6 e a matriz de testes está vinculada às evidências. Controles aplicáveis de LGPD e ASVS foram verificados para o ambiente, com pendências de uso de dados reais explicitadas.
6. Em ambiente local, simular restauração de backup, atendimento de pedido de titular e resposta a incidente com dados sintéticos. Validar MFA e recuperação para perfis administrativos conforme ASVS. A aprovação dos documentos estabelece os critérios; evidências do produto demonstram a execução.
