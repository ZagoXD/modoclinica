# Design system Modo Clínica: pesquisa e decisão

Arquivos desta pasta:

- [design-system.html](design-system.html): tokens e componentes da direção escolhida, com tema claro e escuro.
- [marca.html](marca.html): página da marca (essência, assinatura, cor, tipografia, forma, ícones, movimento, voz e regras de uso).
- [comparativo.html](comparativo.html): registro das três direções avaliadas, lado a lado.

## Decisão

**Direção C, Clareza** (decisão de trabalho de 03/12/2026, pode ser revista). Ameixa como cor de marca, menta como cor de sinal, Manrope em tudo, cantos generosos e barra lateral escura.

## Premissas

- Base branca com uma cor de marca. Tema escuro obrigatório.
- Nome público: **Modo Clínica** (domínio `modoclinica.com.br`). Sem logo nesta fase; a assinatura é tipográfica, com a cruz de saúde como símbolo.
- O sistema precisa servir a telas densas de operação (agenda, cadastros, tabelas) e a relatórios.
- Acessibilidade conforme a especificação 1.0: WCAG 2.2, contraste AA, teclado, foco visível e movimento reduzido.

## Princípios adotados

- **Tokens como fonte única.** Cor, tipo, forma e movimento saem de variáveis; os componentes não têm valores soltos.
- **Movimento com tokens de duração e curva.** Abrir é mais lento que fechar (380 ms entrando, 200 ms saindo). A curva com rebote fica para confirmações.
- **Números tabulares sempre**, para valores em coluna, horários e KPIs.
- **Cor nunca fala sozinha.** Estado tem ponto e palavra; erro tem ícone e texto.
- **Cor de sinal com parcimônia.** A menta marca o que está acontecendo agora (linha do horário, progresso, item ativo) e não substitui o verde de sucesso.
- **Relatórios:** selo de variação em que a seta indica direção e a cor indica se foi bom ou ruim; tabela com cabeçalho fixo e linha de totais.
- **Densidade** compacta, padrão e confortável (linhas de 36, 44 e 54 px).
- **Página da marca dentro do app**, só para administrador, quando o front for reescrito.

## Referências externas

- **Tendência para painéis em 2026**: menos cartões decorativos, mais densidade e uma única cor de destaque, com a cor reservada para estado. Em contexto clínico, poluição visual esconde o que importa. [DEV Community](https://dev.to/thekitbase/saas-dashboard-design-trends-in-2026-with-examples-121m) · [AdminLTE](https://adminlte.io/blog/healthcare-dashboard-design-examples/)
- **Tokens semânticos**: um painel bem feito deve poder trocar de marca alterando de 6 a 8 variáveis. [DEV Community](https://dev.to/thekitbase/saas-dashboard-design-trends-in-2026-with-examples-121m)
- **Exemplos de sistemas de saúde**: CareExpand (shadcn, WCAG AA), Koa Health (tipografia compacta e um único teal), MedPanel (Inter com rótulos em mono). [CareExpand](https://careexpand-style-guide.manus.space) · [Koa Health](https://styles.refero.design/style/a90e846a-d278-47c2-b7fc-9497b5e024da) · [MedPanel](https://kombai.com/examples/templates/medpanel)
- **Fontes para dados**: Inter, IBM Plex Sans e Source Sans 3 são as recorrentes; Geist, Instrument Sans, Plus Jakarta Sans e DM Sans aparecem entre as novas. Conferir algarismos tabulares antes de escolher (Montserrat e Poppins não têm). [Made Good Designs](https://madegooddesigns.com/best-fonts-for-dashboards/) · [Muzli](https://muz.li/blog/best-free-variable-fonts-for-ui-and-web-design-2026/)
- **Concorrentes** (Codental, Simples Dental, Clinicorp): o material público fala de funcionalidades, não de interface. Não há referência visual direta a seguir; a diferenciação fica livre. [UFMG](https://monografias.dcc.ufmg.br/wp-content/uploads/AsafeClementeGadelhaDeMedeiros.pdf) · [Capterra](https://www.capterra.com/p/219187/Simples-Dental/)

## As três direções avaliadas

| | A: Consultório | B: Precisão | C: Clareza (escolhida) |
|---|---|---|---|
| Cor de marca | Verde `#0b7a64` | Azul-aço `#1f5fae` | Ameixa `#5b3a9e` + menta de sinal |
| Neutros | Levemente quentes | Frios (ardósia) | Levemente violáceos |
| Tipografia | Newsreader nos títulos e números de destaque, Figtree na interface | IBM Plex Sans, números em IBM Plex Mono | Manrope em tudo |
| Forma | Raios médios (10/14), sombras suaves | Raios pequenos (6/8), linhas finas, sem sombra | Raios grandes (12/20), botões em pílula, barra lateral escura |
| Densidade | Média (controles de 40 px) | Alta (controles de 34 px) | Arejada (controles de 44 px) |
| Movimento | Calmo, sem rebote | Rápido e seco | Expressivo, com leve rebote |

## Fontes: algarismos tabulares

Medido no navegador comparando a largura de "1111111111" e "0000000000" com `font-variant-numeric: tabular-nums`:

- **Têm algarismos tabulares:** Manrope, Newsreader, IBM Plex Sans, IBM Plex Mono, Figtree, Instrument Sans, Hanken Grotesk, Onest, Public Sans, Schibsted Grotesk, Geologica.
- **Não têm:** DM Sans (a fonte atual do app) e Albert Sans. Com elas, valores em coluna e horários não alinham.

A Manrope, escolhida, tem. A troca da DM Sans no app atual resolve o alinhamento de números.

## Paleta de gráficos validada (direção C)

Validada com o script da skill `dataviz` (faixa de luminosidade, croma mínimo, separação para daltonismo, separação em visão normal e contraste contra a superfície). Passou nos dois temas.

| Tema | Superfície | Séries 1 a 4 |
|---|---|---|
| Claro | `#ffffff` | `#6b46b0` `#1f9e8a` `#d4702f` `#3f7fd0` |
| Escuro | `#18151f` | `#a184e6` `#2fb59c` `#d98246` `#5f98e3` |

As cores de estado (sucesso, alerta, erro, info) são separadas das cores de série e nunca aparecem sem ícone ou palavra.

## Próximos passos

1. Fonte única de tokens em JSON gerando `tokens.css` e o `@theme` do Tailwind 4.
2. Página de design system e da marca dentro do app, só para administrador, usando os componentes reais do Next.
3. Os componentes base da tarefa OD1-11 do backlog.
