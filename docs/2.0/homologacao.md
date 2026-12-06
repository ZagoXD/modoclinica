# Homologação em dev e demonstração em produção

## Dev

- **Assinatura:** usar checkout Mercado Pago no modo Teste, com comprador e cartões do provedor. Demonstrar aprovação, recusa, timeout, renovação, carência e cancelamento pelo contrato e pelo simulador. Credenciais de teste ficam restritas a dev.
- **Nota fiscal:** após o evento de cobrança simulada aprovado ou outro gatilho fiscal de teste, enfileirar um único e-mail por fatura/competência com assunto **[SIMULAÇÃO] Nota fiscal de teste**. Incluir referência fictícia, competência, itens e valor em texto e marcar o corpo como **Sem valor fiscal**. Não gerar chave, XML, DANFSe ou transmissão a emissor. Usar Mailpit localmente. No dev implantado enviar somente para o destino de teste configurado, com destinatários autorizados e registros sem dados clínicos.
- **WhatsApp:** usar o número compartilhado do Sandbox em **My first Twilio account** e conectar o celular de dev com QR ou código de adesão. Ajustar inbound e callback de status do Sandbox para as rotas HTTPS de dev após WA-03. O sandbox já existe e não precisa contratar linha. Usar simulador em regressões e teste real pontual com lista de destinatários, quota e teto. O sandbox da conta paga pode gerar custo. [Sandbox da Twilio](https://www.twilio.com/docs/whatsapp/sandbox)

No teste de criação da assinatura, a API do Mercado Pago aceitou `test_payer@testuser.com` como `payer_email` com o vendedor de teste e devolveu o checkout hospedado em estado pendente. A tentativa foi cancelada sem pagamento. Esse resultado verifica a criação do link. A aprovação usando um cartão de teste e a entrega do e-mail fiscal ainda precisam ser verificadas no dev implantado.

Os contratos locais de fornecedor exercitam a API C# e o PostgreSQL com servidores HTTP descartáveis, sem credenciais externas. Use `python backend-dotnet/tests/run_stack.py provider -v` para checkout, recuperação da parcela e vigência. Use `python backend-dotnet/tests/run_stack.py whatsapp -v` para entrega, confirmação, opt-out, isolamento e limite de três mensagens. O CI agrega a cobertura dessas duas execuções à cobertura unitária e de contrato.

## Clínica fictícia em produção

O operador provisiona uma clínica sintética, com contas nominativas, papéis normais de administrador/recepção/dentista e MFA aplicável. Uma **concessão temporária de demonstração** no backend libera apenas o plano e adicionais escolhidos para aquela clínica. É um direito de uso não comercial separado de assinatura e fatura. A UI mostra **Demonstração · acesso até [data] · sem cobrança**.

1. A operação identifica previamente a clínica como sintética. Serviço ou comando administrativo autenticado permite emitir concessão apenas para clínicas de demonstração em lista autorizada. Registrar clínica, ambiente, plano, recursos permitidos, prazo, finalidade, operador e motivo. O prazo padrão é 24 horas, revogável a qualquer momento. Renovação exige novo registro. Sem autosserviço ou concessão por parâmetros, cookie, cabeçalho ou papel do usuário.
2. O mesmo mecanismo de autorização de tenant e direitos de uso da assinatura paga considera a concessão para esse tenant. O aviso de demo não substitui as verificações no servidor. Usar relógio no backend, limite de uso e alertas de expiração. Uma concessão expirada ou revogada para de autorizar novas ações e envios, mesmo se um job foi enfileirado antes. A plataforma mantém trilha e procedimentos de encerramento de host, canal e conta.
3. A clínica de demonstração não cria checkout comercial, customer no gateway, débito, recorrência, receita nem emissão fiscal real. Aplicar bloqueio no serviço de criação e no worker/adapter, inclusive em tarefas agendadas e retentativas. O extrato operacional e a auditoria identificam essa origem. Clientes comerciais e tentativas normais continuam sujeitos a pagamento e elegibilidade fiscal. A plataforma não concede demo a tenant que já tenha assinatura real.
4. O site de produção da demo pode usar um hostname dedicado com noindex, conteúdo fictício e contato controlado, somente depois de validar o isolamento da origem de produção. O hostname piloto atual da Cloudflare aponta para dev. O painel da demo exige login normal e não usa credenciais públicas ou compartilhadas.
5. O ensaio com o número de produção **Luma WA** é possível para a clínica fictícia depois de publicar WA-03. Validar/remover dependências atuais, salvar configuração anterior, habilitar destinatários de teste permitidos, templates pertinentes e um teto de custo. Trocar somente os callbacks de WhatsApp do remetente, evitando que mensagens legadas sejam atribuídas a um paciente fictício. Executar ensaio controlado, observar logs e desfazer o vínculo ao final ou diante de falhas. Nunca compartilhar o mesmo remetente ativo entre duas clínicas. Validação do Sandbox em dev e validação de Luma WA em produção usam roteamento explícito por ambiente.

## O que demonstrar

| Local | Prova |
| --- | --- |
| Produção, clínica sintética | Login e permissões, agenda, publicação do site de demonstração, confirmação e lembrete enviados pelo número de produção só para o celular autorizado, recebimento de resposta e expiração do acesso. |
| Dev | Jornada completa de assinatura com checkout Mercado Pago Teste e e-mail fiscal simulado. Validar falhas e conciliação, sem processar dinheiro. Para uma apresentação que precise mostrar os dois blocos, abrir dev para checkout e nota simulada e voltar a produção para os fluxos operacionais. |
| Produção, piloto pago posterior | Primeiro pagamento real e NFS-e real somente após aceite da [issue fiscal](https://github.com/ZagoXD/modoclinica/issues/166) e demais verificações comerciais e de privacidade aplicáveis. |

Testar concessão cruzada, tentativa por admin da clínica de criar a própria concessão, troca indevida de tenant, expiração com jobs em fila, revogação concorrente, destinatário não permitido, destino de dev em callback de produção, isolamento de métricas e zero chamadas aos adapters comerciais/fiscais na demo. Registrar duração, operador, confirmação de nenhum evento fiscal ou pagamento e, se houver WhatsApp real, Message SIDs e custos sem dados pessoais nas evidências públicas.
