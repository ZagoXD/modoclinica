# Aceite local da Modo Clínica 1.0

## Como reproduzir

Na raiz, `docker compose up -d --build` inicia frontend, API C#, PostgreSQL e Mailpit. O site usa a porta 3000, o contrato OpenAPI usa a 8080 e o Mailpit usa a 8025. O navegador fala com `/api/v1` na origem do frontend. O frontend encaminha cookies e o cabeçalho de escrita para a API pela rede Docker.

### E-mails transacionais no Resend

O fluxo padrão de desenvolvimento e CI usa Mailpit. Para homologar contra o Resend, preencha `RESEND_API_KEY` e `RESEND_FROM` no `.env` ignorado pelo Git e use `docker compose -f compose.yaml -f compose.resend.yaml` em um projeto isolado, com contas sintéticas e os endereços de teste do fornecedor. `ODONTO_RESEND_PUBLIC_ORIGIN` define a origem HTTPS dos links de recuperação e convite.

Na implantação, configure no backend `Mail__Provider=resend`, `Mail__ResendApiKey` via gerenciador de segredos, `Mail__From` com o remetente verificado e `App__PublicOrigin=https://modoclinica.com`. Convite, recuperação e aviso de troca de senha usam o texto gerado pelo backend. Mantenha o rastreamento de links e de abertura desligado no domínio de envio. O identificador da fila é enviado como tag `outbox_id` e como base da chave de idempotência para correlacionar tentativas no Resend.

Convites e redefinições emitidos pelo backend levam o token no fragmento `#token=…`, que o navegador não envia na requisição da página. A interface transmite o token no corpo do POST e limpa a URL quando a operação termina com sucesso. Durante a transição, o frontend também interpreta links antigos que ainda estejam dentro da validade, de até 48 horas para convites e 30 minutos para redefinição.

A jornada automatizada requer uma stack descartável com dados sintéticos. Use um projeto Compose exclusivo para o teste e, se as portas padrão estiverem ocupadas, ajuste `ODONTO_FRONTEND_PORT`, `ODONTO_DOTNET_PORT` e `ODONTO_MAILPIT_PORT`. Para apontar o Playwright para outras portas, ajuste `MODO_BROWSER_URL` e `MODO_MAILPIT_URL`. Informe o mesmo nome de projeto em `MODO_TEST_PROJECT` para a fixture de validade de links.

```powershell
$env:MODO_TEST_PROJECT = 'modoclinica-aceite'
docker compose -p modoclinica-aceite up -d --build
curl.exe --fail --retry 25 --retry-all-errors --retry-delay 1 http://localhost:3000/api/v1/version
npm ci --prefix frontend
npm exec --prefix frontend -- playwright install chromium
npm run test:e2e --prefix frontend
docker compose -p modoclinica-aceite down --volumes
```

Use `down --volumes` somente no projeto descartável de aceite. O exercício independente de operação roda com `python backend-dotnet/tools/operation_drill.py`.

## Mapa de fluxos e evidências locais

| Fluxos | Superfície local | Evidência |
| --- | --- | --- |
| F01, W01 | Planos e formulário de interesse, sem checkout | Playwright verifica os dois planos, protocolo, teclado e larguras de 360, 768 e 1440 px. |
| F02, F04, F10, W02 | Provisionamento, convite, login, MFA e recuperação | Playwright abre os e-mails no Mailpit, confirma o uso único e a revogação de sessão. O contrato HTTP exercita MFA e os perfis. |
| F03, W06, CL-01 | Dados de clínica, unidades, exceções, equipe sem login, CRO e horários | A jornada de agendamento monta a clínica pelo navegador. O contrato HTTP complementa as validações de expediente, vínculo e limites. |
| F05, W05, CL-02 a CL-04 | Pacientes, responsáveis, convênio, notas e histórico | Playwright verifica cadastro e isolamento de dentista. O contrato HTTP cobre menores, CPF, responsáveis, notas e carteirinha. |
| F06, F07, W04, CL-05 a CL-07 | Agenda, cotação, bloqueios e ciclo de consulta | Playwright reserva, remarca e confirma. O contrato HTTP exercita concorrência, alternativas, tarifa de convênio, zero explícito e auditoria. |
| F08, W03, W07 | Visão geral, notificações, operação e assinatura simulada | Playwright confirma o painel em leitura após suspensão. O contrato HTTP verifica idempotência, carência e avisos. |
| F09, W07 | Direitos do titular e acesso diagnóstico | Playwright percorre protocolo e download. O contrato HTTP testa a exportação de uso único, trilha e revogação da concessão. |
| OD1-23 | Saúde, carga, restauração e resposta a incidente | O ensaio usa PostgreSQL e Docker locais e registra contagens, p95 e retorno da prontidão após falha. |

O [contrato HTTP C#](../../backend-dotnet/tests/http_contract.py) e a [suíte Playwright](../../frontend/tests/pilot.spec.ts) usam fixtures distintas. Execute cada suíte em seu próprio projeto Compose. O frontend pode ser customizado nas telas de `frontend/src/modules`, nos componentes de `frontend/src/design-system` e em `frontend/src/app/globals.css`, conforme o [plano do frontend](plano-frontend-modoclinica.md#estrutura-alvo).

## Pendências para hospedagem e uso de dados reais

O [milestone de produção](https://github.com/ZagoXD/modoclinica/milestone/2) reúne as pendências de implantação e homologação da 1.0. Cada issue descreve seu bloqueio, dependências e critérios de aceite.

O [backlog de publicação](backlog-publicacao-modoclinica-1.0.md) detalha as tarefas e a sequência para desenvolvimento na AWS e produção.

| Tarefa | Entrega | Evidência esperada |
| --- | --- | --- |
| [PRD-01](https://github.com/ZagoXD/modoclinica/issues/51) | Hospedagem e operação da stack | Escolha do ambiente, deploy, migrações, rollback, saúde e alertas. |
| [PRD-02](https://github.com/ZagoXD/modoclinica/issues/52) | Domínio, TLS e perímetro | HTTPS, renovação, proxy externo, cookies Secure, cache e limites. |
| [PRD-03](https://github.com/ZagoXD/modoclinica/issues/50) | Resend | Remetente e DNS verificados, entrega e falha de e-mails transacionais. |
| [PRD-04](https://github.com/ZagoXD/modoclinica/issues/53) | Backups e chaves | Backup cifrado, restauro isolado de dados e chaves, RPO e RTO medidos. |
| [PRD-05](https://github.com/ZagoXD/modoclinica/issues/54) | ASVS no ambiente implantado | Matriz dos controles aplicáveis, evidências e correção dos achados bloqueantes. |
| [PRD-06](https://github.com/ZagoXD/modoclinica/issues/55) | LGPD e preparação para dados reais | Aprovações, fornecedores, retenção, teste de direitos e comunicação de incidentes. |

A escolha da hospedagem começa em [PRD-01](https://github.com/ZagoXD/modoclinica/issues/51). O inventário de privacidade pode avançar em paralelo. Use dados sintéticos para homologar o ambiente implantado antes de liberar dados reais. A [matriz de segurança local](../../backend-dotnet/SEGURANCA-LOCAL.md) registra as evidências existentes, e o [milestone de testes](https://github.com/ZagoXD/modoclinica/milestone/1) acompanha a expansão da regressão.

A cobrança segue simulada. Domínio próprio de clínica, Mercado Pago, WhatsApp, IA e prontuário pertencem às versões previstas na [especificação](especificacao-modoclinica-1.0.md).
