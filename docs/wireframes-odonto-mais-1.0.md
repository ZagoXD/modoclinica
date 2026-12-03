# OdontoMais 1.0 — wireframes

Wireframes de baixa fidelidade. Colchetes representam ações ou campos. Cada quadro define hierarquia e navegação da [especificação 1.0](especificacao-odonto-mais-1.0.md). Componentes e identidade visual serão materializados na implementação.

## W01 — Site principal e planos

```text
┌──────────────────────────────────────────────────────────────────┐
│ OdontoMais       Recursos      Planos      FAQ       [Acessar] │
├──────────────────────────────────────────────────────────────────┤
│ Agenda e operação para clínicas odontológicas                   │
│ Gerencie consultas, pacientes e equipe em um painel.             │
│ [Ver planos]     [Tenho interesse]         Prévia do calendário │
├──────────────────────────────────────────────────────────────────┤
│ Agenda e horários      Pacientes e histórico      Equipe        │
├──────────────────────────────────────────────────────────────────┤
│ SOLO                    CLÍNICA                                 │
│ R$ 79/mês               R$ 149/mês                              │
│ 1 dentista / 1 unidade  5 dentistas / 2 unidades                 │
│ Até 2 logins            Até 8 logins                            │
│ [Tenho interesse]       [Tenho interesse]                       │
│ Acesso de teste · assinatura indisponível nesta versão          │
├──────────────────────────────────────────────────────────────────┤
│ FAQ                       Contato       Privacidade      Termos │
└──────────────────────────────────────────────────────────────────┘
```

Em celular, cabeçalho compacto, CTA principal perto da apresentação e planos empilhados. Formulário de interesse em página própria com nome, clínica, contato e confirmação local. Nenhum CTA leva a pagamento.

## W02 — Login, convite e recuperação

```text
┌─────────────────────────────────────────────┐
│ OdontoMais                 [Voltar ao site] │
│ Acesse sua clínica                          │
│ E-mail   [________________________]        │
│ Senha    [________________________] [Ver]  │
│ [Entrar]                                    │
│ [Recuperar acesso]                          │
│ Mensagem no formulário · estado de envio   │
└─────────────────────────────────────────────┘
```

O convite mostra clínica e e-mail de destino antes da definição de senha. Em recuperação, a primeira tela recebe o e-mail e mostra confirmação neutra. O link abre a tela com dois campos, nova senha e confirmação. Depois de salvar, a pessoa retorna ao login. Link vencido ou usado oferece nova solicitação. Em desenvolvimento e CI, as mensagens ficam disponíveis no Mailpit; em produção, o envio é feito pelo Resend.

## W03 — Painel e ativação

```text
┌────────────────┬─────────────────────────────────────────────────┐
│ Clínica Demo   │ Painel                  [Notificações] [Conta]  │
│ Painel         ├─────────────────────────────────────────────────┤
│ Agenda         │ Hoje     Consultas 08    Pendentes 02           │
│ Pacientes      │ Próximas consultas               [Abrir agenda] │
│ Equipe         │ 09:30  Paciente      Dentista       Confirmada  │
│ Catálogo       ├─────────────────────────────────────────────────┤
│ Configurações  │ Primeiros passos                         2 de 4 │
│                │ ✓ Unidade   ✓ Equipe   [Expediente] [Catálogo]  │
└────────────────┴─────────────────────────────────────────────────┘
```

Dentista autenticado vê somente os próprios números. Em carência, banner indica prazo. Em suspensão, banner explica restrições e oferece acesso à área de plano quando autorizado. Em celular, menu abre por botão e conteúdo segue em coluna única.

## W04 — Agenda, criação e detalhe da consulta

```text
┌──────────────────────────────────────────────────────────────────┐
│ Agenda                              [+ Nova consulta]           │
│ [<] [Hoje] [>]  7 a 13 de dezembro      [Semana] [Mês] [Lista]   │
│ [Unidade ▾] [Dentista ▾] [Status ▾]    [Limpar]                  │
├──────────────────────────────────────────────────────────────────┤
│ 09h  │ Seg       Ter      Qua       Qui      Sex               │
│ 10h  │ Consulta  ·        Bloqueio  ·        Consulta           │
│ 11h  │ ·         ·        ·         Consulta ·                  │
├──────────────────────────────────────────────────────────────────┤
│ NOVA CONSULTA                                                    │
│ [Dentista] [Unidade] [Procedimento] [Paciente ou + Cadastrar]   │
│ [Data]      Horários [09:00] [09:30] [10:30]                     │
│ Duração 30 min · Valor R$ 120 · Tabela da unidade               │
│ [Observação interna]                       [Voltar] [Agendar]  │
└──────────────────────────────────────────────────────────────────┘
```

Desktop usa painel lateral para criar ou ver a consulta. Em celular, o fluxo abre em página e oferece lista cronológica. O detalhe mostra dados, valor registrado e linha do tempo. As ações visíveis seguem papel e estado. Conflito mantém os campos e atualiza apenas os horários. Cancelamento e correção pedem motivo.

## W05 — Pacientes e perfil

```text
┌──────────────────────────────────────────────────────────────────┐
│ Pacientes                                   [+ Novo paciente]   │
│ [Buscar nome, CPF ou telefone________] [Dentista ▾] [Status ▾]   │
│ Nome                     Dentista         Contato      [Abrir]  │
│ …                                                 [Anterior >]  │
├──────────────────────────────────────────────────────────────────┤
│ PERFIL      Ana Paciente · Dra. Demo              [Editar]     │
│ [Dados] [Responsáveis] [Notas internas] [Histórico]              │
│ Dados cadastrais, contato e convênio                            │
│ Próxima consulta                                 [Ver agenda]  │
└──────────────────────────────────────────────────────────────────┘
```

Ao abrir o perfil, manter o dentista visível. Cadastro repetido no mesmo dentista aponta para o perfil existente. A aba de notas aparece conforme autorização; responsáveis e histórico têm ações próprias. Seções podem ser apresentadas em menu de abas que quebra linha em telas estreitas.

## W06 — Equipe, catálogo e unidades

```text
┌──────────────────────────────────────────────────────────────────┐
│ Equipe                                      [+ Novo dentista]   │
│ [Buscar________________] [Unidade ▾] [Ativos ▾]                  │
│ Nome          Especialidade      Vínculo       Login   [Abrir]  │
│ PERFIL   [Dados] [Unidades e salas] [Horários] [Bloqueios]       │
│ [Convidar para acessar] aparece apenas quando autorizado         │
├──────────────────────────────────────────────────────────────────┤
│ Catálogo                                                        │
│ [Procedimentos] [Elegibilidade] [Convênios] [Tabelas de preço]   │
│ [Buscar________________]                          [+ Novo]      │
│ Código       Tipo              Duração       Estado    [Abrir]  │
├──────────────────────────────────────────────────────────────────┤
│ Configurações / Unidades                                       │
│ Unidade e endereço            Expediente           [Editar]     │
│ [Nova unidade]                [Editar horários e exceções]      │
└──────────────────────────────────────────────────────────────────┘
```

São três telas independentes. Ações de edição ficam no contexto da entidade. Ao escolher escopo de tabela, mostrar só os campos aplicáveis, com a regra de precedência à vista.

## W07 — Configurações, privacidade e operação da plataforma

```text
┌──────────────────────────────────────────────────────────────────┐
│ Configurações da clínica                                        │
│ [Clínica] [Unidades] [Usuários] [Plano] [Auditoria] [Privacidade]│
│ PLANO      Clínica · Simulação local · Em carência              │
│ Dentistas 3/5     Unidades 1/2      Logins 3/8                   │
│ [Ver histórico]    [Exportar dados autorizados]                  │
├──────────────────────────────────────────────────────────────────┤
│ OPERAÇÃO DA PLATAFORMA                     [+ Clínica de teste] │
│ [Clínicas] [Interesses] [Auditoria]                              │
│ Clínica Demo       Plano Clínica         [Simular estado ▾]     │
│ Motivo [____________________]             [Aplicar simulação]   │
└──────────────────────────────────────────────────────────────────┘
```

São áreas autenticadas distintas. Usuário da clínica consulta plano e trata seus fluxos autorizados. Operador testa provisionamento, estados de assinatura e acesso diagnóstico por ticket. Também há lista de protocolos no painel de privacidade, com confirmação reforçada para exportação e ações irreversíveis.
