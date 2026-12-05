# Frontend premium da Modo Clínica

Branch de integração `feature/frontend-premium`. As mudanças de implementação entram nessa branch depois de passarem pelo gate obrigatório. [Milestone de execução](https://github.com/ZagoXD/modoclinica/milestone/4)

## Revisão

- A landing atual mostra um texto curto, dois links e a lista simples de planos. O redesign precisa explicar a rotina resolvida, mostrar uma prévia verdadeira da estrutura do produto com dados sintéticos e orientar quem quer participar do piloto.
- O painel já carrega indicadores, configuração, consultas e notificações. O layout atual distribui o conteúdo em linhas com hierarquia parecida. Vamos destacar a agenda do dia, agrupar indicadores e reordenar o conteúdo complementar.
- A agenda usa um controle de data e uma lista simples. Vamos acrescentar seleção visual do dia, navegação entre semanas, retorno para hoje, lista diária com horários e estados e uma divisão clara entre consulta, detalhe e bloqueios.
- Botões, campos, cartões e layouts já são compartilhados. O acabamento entrará nesses estilos e será reaproveitado nas telas existentes.
- A metadata é genérica e falta uma política explícita de indexação. A versão vai identificar as rotas públicas e manter fora do índice as rotas de sessão e clínica. A origem pública vem da configuração do servidor.

A organização de planos por porte e os exemplos de agenda dos produtos do setor serviram de referência para a estrutura. As decisões visuais partem da marca Modo Clínica e do design system Clareza. [Clinicorp](https://www.clinicorp.com/) · [Simples Dental](https://www.simplesdental.com/blog/simples-dental-agenda/) · [Linear](https://linear.app/now/behind-the-latest-design-refresh)

## Tarefas

| ID | Escopo | Aceite |
|---|---|---|
| [FEV-01](https://github.com/ZagoXD/modoclinica/issues/112) · Landing editorial e navegação pública | Hero próprio, prévia com agenda sintética, foto otimizada e navegação para produto e planos. | SSR do conteúdo institucional, H1 único, CTA visível em 360 px, imagens locais e foco acessível. |
| [FEV-02](https://github.com/ZagoXD/modoclinica/issues/114) · Cards de preço, recursos, FAQ e captação | Cards dos planos vigentes vindos da API, três pilares do produto, FAQ e formulário do piloto. | Preços e limites iguais aos do backend, estados de carregamento, vazio e retry, sem checkout e com protocolo do fluxo existente. |
| [FEV-03](https://github.com/ZagoXD/modoclinica/issues/115) · Shell e painel de visão geral | Reforçar marca, ícones e estados de navegação, indicadores e hierarquia das consultas, checklist e avisos. | Papéis, acessos, sessão e notificações preservados. Layout legível em celular e nos dois temas. |
| [FEV-04](https://github.com/ZagoXD/modoclinica/issues/113) · Calendário e rotina de agendamento | Navegação por semana com dia selecionado, hoje, data direta, filtros, lista diária com horário e estado e melhor organização dos formulários. | Fuso da clínica, viradas de mês e ano, filtros e escopo do dentista preservados. Consultas, cotação, edição e bloqueios continuam nas jornadas. |
| [FEV-05](https://github.com/ZagoXD/modoclinica/issues/116) · Acabamento do design system e das telas internas | Bordas, espaçamento, foco visível, superfícies, formulários, botões e estados vazios nas telas existentes. | Usar theme.css para cores. Sem overflow em 360, 768 e 1440 px. Validação em claro e escuro, inclusive nos estados de erro e desabilitado. |
| [FEV-06](https://github.com/ZagoXD/modoclinica/issues/118) · SEO e privacidade das rotas | Metadata pública, canonical e social quando a origem for configurada, robots e sitemap, páginas privadas e de acesso com noindex. | SEO validado no HTML e endpoints locais. Canonical nunca vem do Host da requisição. CSP, proxy, isolamento e ausência de indexação de área privada preservados. |
| [FEV-07](https://github.com/ZagoXD/modoclinica/issues/117) · Storybook, testes e validação da branch | Incluir novas stories e atualizar matriz, rodar CI, validar scanner de cobertura e revisar capturas de site, painel e agenda. | 265 testes atuais preservados ou ampliados, gates de 95%, catálogo estático, axe, Playwright, build e CI da branch. A entrega integra em feature/frontend-premium. |

## Contratos

- A agenda continua operada pela clínica. Preços e limites são os da API e o contato comercial continua no fluxo de interesse do piloto.
- Sessão, isolamento por clínica e escopo profissional continuam no contrato atual. A agenda continua usando o fuso da clínica e as consultas de mesmo origin.
- Os exemplos comerciais não contêm dados de pacientes. As imagens são locais. O Storybook continua separado do Compose.

## Configuração de SEO

Defina `MODO_PUBLIC_SITE_URL` como a origem HTTPS pública, sem caminho, query ou fragmento. Quando configurada, a aplicação usa essa origem para os links canônicos e Open Graph, anuncia o sitemap em `/robots.txt` e lista em `/sitemap.xml` a landing, os termos e a página de privacidade. No ambiente local, mantenha a variável vazia. O painel e as rotas de sessão usam `noindex, nofollow` em qualquer ambiente.
