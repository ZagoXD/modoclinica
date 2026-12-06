# Modo Clínica 2.0

O Modo Clínica passa a cobrar pela plataforma com assinaturas recorrentes do Mercado Pago. A clínica pode contratar um site público com um domínio próprio e usar seu WhatsApp oficial para confirmações, comprovantes e lembretes de agenda. Uma clínica solo tem o mesmo limite de um domínio que uma clínica com vários dentistas. O paciente solicita atendimento pelo contato publicado e a recepção continua responsável pelo agendamento. A automação de conversas com IA permanece no escopo da 3.0.

O piloto usa `clinica-piloto.modoclinica.com` como referência direta do túnel de dev e `clinica.pokenathso.com.br` para validar o fluxo de domínio externo com Cloudflare for SaaS.

- [Arquitetura, decisões e fluxos](fluxos.md)
- [Preços propostos, franquias e cenários de custo](comercial.md)
- [Assinaturas, conciliação e emissão de NFS-e](assinaturas-e-fiscal.md)
- [WhatsApp, migração, vínculo e contratação de números](whatsapp.md)
- [Backlog, dependências e critérios de aceite](backlog.md)
- [Fluxograma e matriz de aceite](aceite.md)
- [Homologação em dev e demonstração em produção](homologacao.md)
- [Validação inicial e configuração dos fornecedores](integracoes.md)
- [Liberação comercial e ações do titular](liberacao-comercial.md)

## Decisões para revisão

1. Manter Solo a R$ 79 e Clínica a R$ 149. Vender Site e WhatsApp como adicionais, com franquia de mensagens previsível. Cobrar linha Twilio e registro de domínio separadamente quando solicitados.
2. Cobrar mensalmente pelo Mercado Pago. Dev já homologa o checkout incorporado com CardForm e envia o e-mail de nota fiscal simulada. O modo comercial depende de MP-06. A emissão assistida em produção depende da transição cadastral para ME e da validação contábil antes da primeira venda, acompanhadas na [issue #166](https://github.com/ZagoXD/modoclinica/issues/166).
3. Usar o sandbox da conta paga para dev e reservar Luma WA para ensaio controlado. Integrar Embedded Signup e uma subconta por clínica para clientes externos. A clínica pode trazer número próprio ou solicitar a contratação de uma linha pelo painel, com aprovação assistida.
4. Homologar com dados fictícios primeiro. Para apresentações em produção, conceder acesso temporário a uma clínica sintética, sem checkout nem emissão fiscal real. Promover cada adicional para clientes somente após validar fornecedor, custo, isolamento e operação.

O homologador usa dados fictícios, credenciais de teste e o mesmo contrato de testes do projeto. Uso com dados reais e ativação de cobranças e envios reais passam pelo aceite aplicável de [LGPD](../lgpd-modoclinica.md) e [ASVS](../asvs-5-modoclinica.md). As issues da 1.0 permanecem no [backlog de publicação](../1.0/backlog-publicacao-modoclinica-1.0.md).
