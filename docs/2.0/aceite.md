# Matriz de aceite da 2.0

Os IDs abaixo identificam famílias de cenários e devem aparecer nos PRs e nas evidências. Contratos HTTP usam dois tenants, incluindo uma clínica solo e outra com mais de um dentista, perfis de recepção e admin e recursos sintéticos de cada ambiente. Para cada caso de rejeição, verificar a ausência dos efeitos indevidos no banco, na fila e no fornecedor simulado. Habilitar testes de terceiros somente em fluxo manual de homologação.

## Fluxo de ponta a ponta

```mermaid
flowchart TD
    A[Admin escolhe plano e preenche perfil fiscal] --> B[API congela oferta e cria tentativa]
    B --> C[Checkout hospedado Mercado Pago]
    C --> D[Retorno ao painel em confirmação pendente]
    C --> E[Webhook ou reconciliação]
    E --> F{Pagamento aprovado e conciliado?}
    F -->|Não| G[Exibir pendência ou enviar para revisão]
    F -->|Sim| H[Ativar vigência e direitos contratados]
    H --> I[Fila fiscal conforme competência aprovada]
    I --> J[Operação emite NFS-e e publica no painel]
    H --> K{Adicional contratado?}
    K -->|Site| L[Validar domínio e publicar revisão]
    K -->|WhatsApp| M[Vincular WABA e remetente]
    M --> N[Agenda gera eventos e consome franquia]
```

## Assinaturas e fiscal

| ID | Cenário e camada | Aceite |
| --- | --- | --- |
| BIL-01 | Oferta, preços e papéis. Unidade, HTTP e navegador. | Matriz Solo/Clínica, combinações mensal/avulso e valores em centavos. Admin só contrata para si. Rejeitar manipulação de preço, plano ou tenant e oferta vencida. |
| BIL-02 | Tentativa simultânea, abandono ou timeout. PostgreSQL e contrato. | Clique duplo devolve mesma tentativa. Renovar tentativa após reconciliação. Nenhuma segunda assinatura em resposta incerta. Aprovação tardia não duplica vigência. |
| BIL-03 | Autorização sem pagamento, pendência, aprovação, recusa e chargeback. Unidade e contrato. | Sem acesso após mero retorno, contrato autorizado ou pagamento pendente. Aprovação concede uma vigência; recusas tardias não a removem. Contestação vai para revisão. |
| BIL-04 | Notificações inválidas, duplicadas, invertidas e perdidas. HTTP e PostgreSQL. | Assinaturas de webhook inválidas não processam. Datas, referências, moedas, conta e ambiente não casam por coincidência. Reconciliação recupera ausência sem estender vigência duas vezes. |
| BIL-05 | Renovação, virada de fuso, datas de mês e carência. Unidade e E2E. | Calendário previsível e testado. Dia 0 e dias 3/7 geram aviso único. Dia 8 restringe escrita e adicionais, sem impedir regularização e acesso fiscal. Pagamento elegível reativa. |
| BIL-06 | Alterar, cancelar e mudar método de pagamento. Contrato e E2E. | Aceite de novo preço, janela segura, downgrade incompatível, encerramento futuro, falha de API e corrida com renovação, com estado explicável e sem cobrança paralela automática. |
| BIL-07 | Estorno, perda de evento e mudança de ambiente. Contrato. | Conciliar valor bruto, líquido, parcelas e estorno parcial ou total. Simulação nunca concede direitos reais e erro fiscal não duplica cobrança. |
| NF-01 | Perfil, competência e fila. Unidade e PostgreSQL. | Mesmo pagamento ou evento contábil processado duas vezes cria uma pendência por chave fiscal. Em dev, gera e-mail marcado como simulação e não chama o emissor. Corrigir dados futuros preserva snapshot autorizado. |
| NF-02 | Emissão manual, falha e retomada. Contrato e navegador. | De pendente a emitida, com consulta após timeout, chave de acesso, rastreio e aviso reenviável. Login de outra clínica nunca obtém XML/DANFSe. |
| NF-03 | Rejeição, alteração fiscal, estorno e cancelamento. Contrato. | Revisar e substituir/cancelar com trilha. Não apagar a original. Confirmar responsabilidade fiscal para avulsos, competência e regras 2027. |

## Domínio e publicação

| ID | Cenário e camada | Aceite |
| --- | --- | --- |
| PUB-01 | Normalização e concorrência. Unidade e PostgreSQL. | Detectar case/ponto final/IDN, host reservado e pedido de duas clínicas pelo mesmo domínio. Adicional desabilitado não publica. |
| PUB-02 | DNS e certificado em todos os estados. Contrato e ensaio Cloudflare. | Estado inválido ou pendente é visível. Host publicado só após prova de DNS, TLS de borda e origem. Cobrir domínio que vence, CNAME removido, renovação e desligamento. |
| PUB-03 | Edição, publicação e visibilidade. Storybook, HTTP e E2E. | Rascunho, preview, revisão publicada e rollback. Conteúdo HTML não autorizado não é executado. Catálogo público não revela campos privados. |
| PUB-04 | Isolamento de host e ambiente. Contrato e ensaio implantado. | Danos de configuração não expõem API privada, painel, sessão, dados de outro tenant nem produção via host de dev. Hosts sem vínculo negam. |
| PUB-05 | Cache, troca e desativação. HTTP e E2E. | Cache invalida publicação, carência e desligamento por host. Domínio só troca de titular após renovar prova. Alias valida canonical e não indexa preview ou dev. |
| PUB-06 | Cotação, renovação e devolução. Contrato e ensaio assistido. | Preço e aceite auditáveis, sem editar MX ou comprar por timeout às cegas. Registros de novo titular ou transferência documentados e DNS removível. |

## WhatsApp

| ID | Cenário e camada | Aceite |
| --- | --- | --- |
| WAP-01 | Entrada via sandbox, número existente ou linha não registrada. Contrato e ensaio Twilio. | Sandbox e produção têm rotas separadas. A plataforma distingue número de telefone, WABA, remetente e subconta, com mensagens de erro específicas. |
| WAP-02 | Embedded Signup fechado, OTP expirado, reverificação ou WABA de outro tenant. Contrato do adapter. | Estado retomável, nenhuma ativação indevida. Token/OTP fora de histórico e logs. |
| WAP-03 | Número em app ou em provedor anterior. Ensaio guiado. | Opção de canal dedicado e aviso sobre perda do uso do app; migração depende de aceite com janela e plano de recuperação. |
| WAP-04 | Compra em estoque, falta de DDD, cotação vencida, alteração de preço, bundle negado. Contrato e navegador. | Pagamento e provisionamento bloqueiam sem aceite e validação. Falha parcial consultável e reembolsável conforme plano. |
| WAP-05 | Compra duplicada/timeout, número comprado e registro negado, liberação falha. PostgreSQL e contrato. | Só uma compra; consultar resultado antes de repetir. Registrar custo, pausar o canal, retentar reconciliação e encaminhar devolução/liberação assistida. |
| WAP-06 | Agendar, remarcar, cancelar, criar perto do horário. Unidade e E2E. | Comprovante e lembrete por versão. Fuso e janela corretos. Mensagem atrasada não sai e alteração descarta lembrete antigo. |
| WAP-07 | Opt-out, número alterado e responsável por menor. Contrato e E2E. | Revalidar destinatário e opt-in ao aceitar envio. Remover lembrete pendente após opt-out e preservar agenda independentemente do canal. |
| WAP-08 | Confirmação, pedido de remarcação, telefone compartilhado e resposta livre. Contrato e E2E. | Confirmar apenas consulta inequívoca da clínica e do número. Encaminhar demais respostas à recepção. Não cancelar automaticamente. |
| WAP-09 | Limite de franquia, último crédito concorrente e cobrança em carência. PostgreSQL e contrato. | Reserva não negativa, deduplicada e sem cobrança variável. Entrada não consome franquia. Renovação confirmada abre novo saldo uma vez. |
| WAP-10 | Template rejeitado, falta de janela, assinatura errada ou callback invertido. HTTP e contrato. | Envio bloqueado, callback inválido sem efeito, estado reconciliado. Duplicatas não alteram agenda nem saldo. |
| WAP-11 | Provedor indisponível, credencial rotacionada, abandono de número. Contrato e ensaio assistido. | Modo manual permanece. Reprocessamento limitado e sem reenvio cego. Offboarding remove callbacks, acessos e custos de linha conforme contrato. |

## Clínica de demonstração

| ID | Cenário e camada | Aceite |
| --- | --- | --- |
| DEMO-01 | Criar, renovar, expirar e revogar a concessão. Postgres e contrato. | Só operação habilitada concede acesso à clínica sintética. Admin da clínica não se concede acesso. A vigência controla acesso e jobs mesmo sob concorrência. |
| DEMO-02 | Tentar manipular clínica, acesso, cobrança ou nota. Contrato e navegador. | Sem concessão cruzada nem chamadas aos adapters de cobrança ou fiscal. A tela indica demonstração e vencimento. |
| DEMO-03 | Ensaio com número de produção. Ensaio assistido. | Destinatário allowlisted recebe a mensagem, responde, callback assinado entra no tenant da demo e configuração anterior pode ser restaurada. Sandbox de dev permanece separado. |

## Evidências de lançamento

- Reportar PR/check, commit, ambiente, configuração simulada ou real, IDs das jornadas, casos, resultado persistido, responsável e caminho de rollback. Em testes locais e CI usar fixtures e mocks nas stories, sem acesso aos fornecedores reais.
- Aplicar os limiares do [plano de qualidade](../plano-testes-modoclinica.md). Cobrir permissões, acessibilidade, mobile, SEO e estados vazios, carregamento, falha, retentativa e sucesso. Seguir o [contrato do projeto](../../AGENTS.md) para build, formatação, API, integrações, UI e Storybook.
- Antes de ligar uma flag real, demonstrar rollback sem perda de faturas, documentos ou mensagens aceitas, conciliar primeiro ciclo e registrar os aceites contábil, comercial, LGPD e ASVS aplicáveis. Os quatro issues pausados da 1.0 mantêm seu histórico e estado. Prospecção e demonstração usam dados fictícios; operação com clientes reais depende do aceite aplicável.
