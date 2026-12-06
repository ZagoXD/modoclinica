# Modo Clínica — especificação funcional e técnica 1.0

A 1.0 fecha a operação local do site principal e do painel clínico, com API ASP.NET Core em C#, PostgreSQL, frontend Next.js redesenhado e CI obrigatório nos PRs. O [levantamento do produto](../levantamento-modoclinica.md) fundamenta a decisão. Em caso de divergência sobre lançamento e cobrança, vale esta especificação. Os wireframes, os contratos dos fluxos e as referências de [LGPD](../lgpd-modoclinica.md) e [ASVS 5.0.0](../asvs-5-modoclinica.md) foram aprovados pelo responsável pelo produto. A equipe deverá demonstrar os controles aplicáveis na validação.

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
| F05 Cadastrar paciente | Recepção escolhe dentista, busca por nome, CPF ou telefone e completa dados, responsável e plano habitual, quando aplicáveis. | Duplicidade de CPF aponta ao cadastro autorizado. Telefone compartilhado gera alerta. Pendências de ativação ficam visíveis no rascunho. |
| F06 Agendar | Em Agenda, escolhe dentista, unidade, procedimento, paciente, modalidade e horário. Confere preço, duração e regra aplicada. API revalida condições em transação. | Conflito preserva o formulário. Alteração da cotação exige nova confirmação. Convênio sem tarifa exige resolver a pendência ou escolher Particular explicitamente. |
| F07 Operar atendimento | No detalhe, operador autorizado confirma, remarca, cancela, conclui ou marca falta. O dentista pode concluir e marcar falta nas próprias consultas conforme matriz. | Alteração de estado registra autor, instante e motivo quando exigido. Remarcação com conflito mantém a consulta anterior. |
| F08 Simular assinatura | Operador acessa /operacao/clinicas e simula troca de plano, carência, suspensão ou reativação. O administrador vê o resumo em /app/configuracoes/plano. | Plano e estado são auditados. Suspensão bloqueia mutações operacionais na API, mantém leitura autorizada e exportação administrativa. Não há link ou sessão de checkout. |
| F09 Privacidade e suporte | Administrador trata protocolo em /app/configuracoes/privacidade, verifica escopo do paciente, executa ação autorizada e registra resultado. | Exportação é temporária e auditada. Operador da plataforma atua em metadados e só recebe acesso diagnóstico limitado sob autorização temporária registrada. |
| F10 Recuperar acesso | Usuário informa o e-mail em /recuperar-acesso, abre o link recebido no endereço cadastrado e define a nova senha em /redefinir-senha. | Pedido confirmado com mensagem neutra. Após redefinir, as sessões existentes são revogadas e o usuário retorna ao login. Link expirado ou já usado oferece novo pedido. |

### Recuperação por e-mail

1. Aceitar o pedido de recuperação com resposta neutra para contas existentes, desconhecidas ou inativas. Enfileirar a entrega de modo a reduzir diferenças de tempo entre as respostas. Limitar pedidos por conta e origem sem bloquear o login normal.
2. Enviar somente ao e-mail cadastrado e elegível. Gerar token opaco, de uso único, com validade inicial de **30 minutos**. Armazenar somente seu hash no registro de recuperação, invalidar o token anterior ao emitir outro e consumir o novo token na mesma transação que altera a senha. O link usa a origem configurada do painel. Abrir o link apenas exibe o formulário, e o envio bem-sucedido da nova senha é que consome o token.
3. Revogar sessões existentes após a redefinição, enviar aviso de senha alterada e pedir novo login. A recuperação de senha preserva a exigência de MFA e segue o fluxo próprio de recuperação de MFA quando necessário. Guardar trilha de solicitação e desfecho sem registrar senha, token ou link.
4. **Local e CI:** usar Mailpit no Compose para capturar convites, links e avisos. Manter SMTP na rede interna do Compose e a interface acessível apenas no host local. Os testes end-to-end confirmam que o e-mail chegou pelo Mailpit e abrem o link, sem entrega a endereços reais.
5. **Produção:** usar Resend para os mesmos e-mails transacionais. Antes da ativação pública, verificar o domínio remetente, configurar segredos no servidor, registrar o fornecedor no inventário de tratamento e testar envio, entrega e falha com caixas de homologação. Usar remetente da Modo Clínica para identidade e convites, independentemente do domínio público opcional da clínica.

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
    M --> V["Escolher Particular ou Convênio"]
    V --> W{"Modalidade disponível?"}
    W -->|"Não"| Y["Corrigir plano ou tarifa, ou escolher Particular"]
    Y --> V
    W -->|"Sim"| N["Consultar horário, duração e preço"]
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

### 2.1 Cadastro do dentista

| Campo | Obrigatoriedade e comportamento |
|---|---|
| Nome completo | Obrigatório para salvar. |
| CRO principal | Número de inscrição e UF em campos separados. Ambos são obrigatórios para ativar o dentista e oferecê-lo em novas consultas. O número é texto e preserva zeros iniciais e eventual sufixo. |
| Contato e especialidades | Telefone, e-mail e especialidades conforme a operação. E-mail é exigido se o administrador emitir convite de acesso. A seleção de especialidade usa o catálogo da clínica. |
| Unidade e agenda | Vincular pelo menos uma unidade ativa, com sala opcional. Horários e grade por unidade habilitam a oferta de horários. |
| Estado | Rascunho, ativo ou inativo. Rascunho pode ser complementado sem CRO. Histórico de consultas permanece consultável após desativação. |

O cadastro mantém um CRO principal na 1.0. Unicidade de **UF + inscrição normalizada** dentro da clínica, sem vincular nem pesquisar cadastros de outras clínicas. Validação automática confere preenchimento, formato e duplicidade. A conferência da situação profissional é manual, pelo link de consulta do CFO, sem dependência externa para execução local. Apenas administrador edita registro, especialidades, vínculo e estado. Login próprio continua opcional. A ativação exige CRO completo e vínculo com unidade ativa. Sem horário configurado, o profissional ativo aparece sem disponibilidade. [Consulta de profissionais do CFO](https://website.cfo.org.br/busca-profissionais/)

### 2.2 Cadastro do paciente e responsável

| Campo | Obrigatoriedade e comportamento |
|---|---|
| Dentista e nome completo | Obrigatórios desde o primeiro salvamento. A escolha de dentista define a fronteira do cadastro, das notas e do histórico. Para outro dentista, criar um cadastro próprio sem copiar notas ou consultas. |
| Faixa etária e nascimento | Informar adulto, menor de 18 anos ou a confirmar. Nascimento é opcional para adulto e obrigatório para concluir cadastro de menor. Quando informado, validar data não futura e calcular a faixa no fuso da clínica. Faixa a confirmar permite salvar em rascunho e deve ser resolvida para ativar o cadastro. |
| Contato operacional | Exigir telefone ou e-mail do paciente ou de um responsável ativo para ativar. Identificar se um telefone também é WhatsApp é opcional e não dispara comunicação na 1.0. |
| CPF | Opcional. Se informado, normalizar para dígitos, validar antes de salvar e garantir unicidade no par clínica e dentista. Telefone normalizado compartilhado gera aviso e pode ser mantido. |
| Responsável | Exigir para ativar o cadastro de menor. Registrar nome, vínculo, contato e se atua como responsável legal, com identificação do contato principal. O operador autorizado confirma a representação conforme o processo de privacidade da clínica. Para adulto, cadastro de responsável é opcional. |
| Convênio habitual | Opcional. Vincular um plano ativo de uma operadora da clínica. O número da carteirinha, quando realmente necessário à rotina, é texto opcional e fica restrito a perfis autorizados no detalhe. Mudança de plano atualiza o perfil sem sobrescrever consultas anteriores. |

O fluxo é **Dentista → busca → dados → responsável quando aplicável → convênio opcional → revisão**. Rascunho pode ser salvo sem completar dados necessários à ativação. Consultas novas usam cadastro ativo. Administrador ou recepção autorizada preenchem os dados; notas internas mantêm as permissões da matriz. CPF e carteirinha aparecem mascarados em listas e ficam fora dos logs operacionais. Busca exata normalizada por CPF respeita o escopo do dentista e só aponta ao cadastro existente quando autorizado. Inativar paciente preserva histórico. Reativar exige os mesmos campos e as mesmas verificações da ativação.

### 2.3 Convênios, procedimentos e tabelas

| Cadastro | Regras da 1.0 |
|---|---|
| Operadora | Nome obrigatório, código interno opcional, estado ativo/inativo. É configurada pela clínica. |
| Plano | Operadora ativa, nome obrigatório, código interno opcional e estado ativo/inativo. Plano não é elegível para novos vínculos e novas consultas quando ele ou sua operadora estiverem inativos. |
| Procedimento | Código interno único na clínica, nome, duração em minutos inteiros positivos e preço-base em BRL são obrigatórios. Especialidade, orientações e margens são configuráveis. Lista de elegibilidade vazia permite profissionais ativos com vínculo à unidade. Se preenchida, limita a oferta aos profissionais selecionados. |
| Tabela | Nome, escopo, estado e linhas por procedimento. Escopos permitidos: convênio por plano, dentista, unidade ou clínica inteira. Exigir apenas o vínculo do escopo escolhido e validar que pertence à clínica. |
| Linha da tabela | Procedimento e valor em BRL obrigatórios. Duração opcional, inteira e positiva. O banco impede duas tarifas ativas para o mesmo procedimento e mesmo alvo de escopo. Valores são exatos, com duas casas decimais e sem negativos. Valor zero só vale quando explicitamente cadastrado. |

O administrador altera catálogo, operadoras, planos e tabelas. Recepção consulta os itens da clínica e escolhe a modalidade da consulta. Dentista vê os itens aplicáveis à própria operação. Desativação mantém referências históricas e impede uso novo. As tabelas são conteúdo interno. O preço operacional registrado independe do preço das assinaturas do SaaS.

### 2.4 Modalidade e cotação do agendamento

Antes de consultar horários, a recepção seleciona dentista, unidade, procedimento, paciente e **Particular** ou **Convênio**. O plano habitual do paciente é sugerido se estiver ativo. Selecionar outra modalidade exige ação explícita. Para usar outro plano, atualizar o vínculo no cadastro antes da cotação. O painel indica duração, valor em BRL, modalidade e origem da tarifa.

| Cenário | Resultado esperado |
|---|---|
| Particular, inclusive para paciente com plano cadastrado | Aplicar dentista → unidade → clínica → preço-base. Ignorar tarifas de convênio. |
| Convênio com plano ativo e tarifa ativa para o procedimento | Aplicar a tarifa do plano. Mostrar o valor operacional registrado e indicar que a cobertura é confirmada fora do sistema. |
| Convênio sem plano ativo ou sem tarifa ativa para o procedimento | Bloquear a reserva nessa modalidade. Mostrar o motivo e permitir corrigir o cadastro, solicitar ao administrador a tarifa adequada ou escolher explicitamente Particular e recalcular. |
| A linha escolhida não define duração | Usar duração do procedimento. As mesmas regras são usadas para oferecer horários e efetivar a reserva. |
| Tarifa, modalidade ou duração muda entre a prévia e a confirmação | A API refaz a cotação sem confiar no preço enviado pelo navegador. Se as condições apresentadas mudarem, devolver conflito acionável com a nova cotação. Confirmar novamente antes de gravar. |
| Reabrir consulta depois de alterar plano, preço ou catálogo | Exibir modalidade, identificação histórica do plano quando aplicável, valor, duração e origem da tarifa gravados na consulta. |
| Remarcar só data ou hora | Manter as condições gravadas e revalidar elegibilidade e disponibilidade com a duração registrada. Se a modalidade já não estiver disponível, exigir correção explícita antes de remarcar. |
| Mudar paciente, dentista, unidade, procedimento, modalidade ou plano | Recalcular e mostrar as novas condições antes de aplicar. Trocar de dentista exige selecionar o cadastro de paciente correspondente. Em caso de falha, preservar a consulta e o horário originais. |

A reserva registra modalidade, plano quando aplicável, seu identificador e nome histórico, moeda, valor, duração e origem da cotação. Alterações posteriores registram autor e condições anteriores e novas no histórico, sem armazenar carteirinha na consulta. O valor é calculado pelas regras publicadas no catálogo, sem campo de desconto ou alteração manual no agendamento. O sistema registra o valor operacional e a escolha da recepção. Cobertura, elegibilidade do beneficiário perante a operadora, guias, coparticipação, faturamento, reembolso e integração com operadoras ficam fora da 1.0. [ANS sobre cobertura do plano](https://www.gov.br/ans/pt-br/assuntos/consumidor/o-que-o-seu-plano-de-saude-deve-cobrir-1)

### 2.5 Cenários de aceite dos cadastros e da cotação

| ID | Resultado verificável |
|---|---|
| CL-01 | Dentista sem CRO completo salva como rascunho. Ativação exige registro completo e unidade ativa. Inscrição duplicada na mesma UF é recusada dentro da clínica. Dentista não aparece em horários de outro usuário que tenha acesso restrito. |
| CL-02 | Adulto com contato e sem CPF pode ser ativado. Menor exige nascimento coerente e responsável legal com contato. Perfil com faixa a confirmar só fica em rascunho. |
| CL-03 | CPF igual no mesmo dentista é recusado inclusive em corrida. Mesmo CPF em outro dentista ou clínica é possível com notas e histórico distintos. Telefone familiar gera alerta e permite continuar. |
| CL-04 | Plano de operadora inativa fica indisponível para novo atendimento. Cadastro histórico e consulta anterior permanecem legíveis. Carteirinha permanece mascarada onde se aplica e ausente dos logs, auditoria genérica e cópia de agendamento. |
| CL-05 | Recepção não altera tabela, registro profissional ou preço manualmente. Particular respeita a precedência ainda que o paciente possua convênio. Convênio válido tem seu próprio valor e duração. Sem tarifa, não existe conversão automática para Particular. |
| CL-06 | Linha de tarifa ausente e valor zero têm resultados distintos; preço de outro tenant ou de escopo diferente não é usado. Mesmo alvo e procedimento não admitem duas tarifas ativas. |
| CL-07 | Preço alterado entre prévia e confirmação pede nova confirmação. Alterar tabela após reservar preserva o histórico. Remarcação sem mudança de contexto congela preço e duração. Mudança de contexto recalcula e, se falhar, preserva a reserva original. |

## 3. Navegação e critérios de UX

- **Site principal:** início, planos, interesse, login, privacidade e termos. Conteúdo comercial de preços se refere ao SaaS. Exibir mensagem de acesso de teste e desabilitar qualquer ação que sugira pagamento imediato.
- **Painel:** visão geral, agenda, pacientes, equipe, catálogo e configurações. Unidades ficam em Configurações; responsáveis, notas e histórico ficam no perfil do paciente; horários e vínculos ficam no perfil do dentista. Planos, usuários, auditoria e privacidade ficam em Configurações conforme direito de acesso.
- **Operação da plataforma:** entrada autenticada própria, listagem de clínicas de teste, provisionamento, contratos simulados, acesso de suporte auditado e revisão dos interesses locais. A navegação é distinta da área clínica.
- **Padrões:** manter filtros da agenda e pesquisa de pacientes durante navegação de ida e volta; informar campos obrigatórios e erros junto ao campo; retornar foco ao acionador após fechar modal; usar skeleton de dimensão estável, spinner localizado na atualização e feedback de gravação. Restringir ações enquanto o envio estiver em andamento. Manter botão de tentar novamente nos erros recuperáveis.
- **Responsivo:** testar a 360, 768 e 1440 px com nomes longos, alto contraste, zoom e teclado. Em telas estreitas, agenda também oferece lista cronológica, menus agrupam ações e tabelas não empurram o layout. Conteúdo normal não depende de rolagem horizontal para acessar ações.
- **Referência de layout:** [wireframes do site, do painel e da operação](wireframes-modoclinica-1.0.md).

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

O workflow GitHub Actions roda em pull requests e no push de `main`. Os jobs são selecionados pelo diff entre a base e a revisão testada. Mudanças mistas executam todas as áreas afetadas. Alterações na CI, caminhos desconhecidos e ausência de base executam todas as áreas. PRs exclusivamente de documentação executam a detecção e o check obrigatório **CI required**. Esse check aplica os resultados à proteção de `main` e falha se uma verificação exigida falhar, for cancelada ou for dispensada. A execução manual roda todas as áreas. Os testes usam dados sintéticos e permissões mínimas. [GitHub sobre verificações obrigatórias](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)

| Check da 1.0 | Evidência exigida |
|---|---|
| Formatação e lint | C# com .editorconfig e dotnet format --verify-no-changes; TS/TSX com Prettier e ESLint. Fixar versões por SDK e lockfiles. O check apenas verifica. [Microsoft sobre dotnet format](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-format) |
| Build | Restaurar dependências de forma reproduzível; compilar API Release, verificar tipos e gerar build de produção do Next.js. Verificar build dos contêineres e configuração Compose para instalação local limpa. |
| Unitários | Regras puras de preço, duração, intervalos, estados de agenda, direitos do plano e adaptação de payloads do frontend. Usar relógio controlado e fixtures sem banco. |
| Integração | Subir PostgreSQL real, aplicar migrações em banco vazio, testar API, autorização e corrida da agenda por requisições concorrentes. Incluir contrato HTTP com fixtures fixas e seed de duas clínicas. [Microsoft sobre testes de integração](https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests?view=aspnetcore-10.0) |
| Ponta a ponta | Navegador automatizado para convite, acesso, recuperação pelo link do Mailpit, criação de dentista sem login, cadastro de paciente, agendamento, remarcação, suspensão simulada e ausência de checkout. Cobrir link vencido, já usado, e-mail desconhecido, conta inativa e revogação de sessão. Guardar relatórios e traces sanitizados quando falhar. |
| Segurança | Verificar dependências e segredos conforme [ASVS](../asvs-5-modoclinica.md). Evidência manual complementa os controles não automatizáveis. |

A suíte de referência Django é histórica. O Compose e o CI do produto usam a API C#. Para fechar a 1.0, o alvo C#/Next.js deve ter todos os checks da tabela, executados conforme as áreas afetadas. Validar a proteção do GitHub com PR de teste, uma execução verde e uma falha controlada que impeça o merge.

## 7. Definição de pronto da 1.0

1. Uma instalação limpa sobe via Compose e o guia local leva da criação da clínica à consulta concluída usando apenas dados sintéticos.
2. Os fluxos F01 a F10, os casos CL-01 a CL-07 e a matriz de permissões estão cobertos por testes. Disponibilidade e reserva usam as mesmas regras e uma garantia concorrente persistida.
3. O painel e o site principal correspondem aos wireframes aprovados com os estados de UX e comportamento responsivo descritos. Pacientes, responsáveis e equipe têm navegação explícita.
4. Plano simulado funciona com estados e limites verificados. Checkout, pagamentos e webhooks externos permanecem desabilitados na 1.0.
5. PRs exigem as verificações da seção 6 e a matriz de testes está vinculada às evidências. Controles aplicáveis de LGPD e ASVS foram verificados para o ambiente, com pendências de uso de dados reais explicitadas.
6. Em ambiente local, simular restauração de backup, atendimento de pedido de titular e resposta a incidente com dados sintéticos. Validar MFA e recuperação para perfis administrativos conforme ASVS. A aprovação dos documentos estabelece os critérios; evidências do produto demonstram a execução.
