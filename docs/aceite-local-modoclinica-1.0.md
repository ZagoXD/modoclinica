# Aceite local da Modo Clínica 1.0

## Como reproduzir

Na raiz, `docker compose up -d --build` inicia frontend, API C#, PostgreSQL e Mailpit. O site usa a porta 3000, o contrato OpenAPI usa a 8080 e o Mailpit usa a 8025. O navegador fala com `/api/v1` na origem do frontend. O frontend encaminha cookies e o cabeçalho de escrita para a API pela rede Docker.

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

O [contrato HTTP C#](../backend-dotnet/tests/http_contract.py) e a [suíte Playwright](../frontend/tests/pilot.spec.ts) usam fixtures distintas. Execute cada suíte em seu próprio projeto Compose. O frontend pode ser customizado em `frontend/src/components/modo` e `frontend/src/app/globals.css`.

## Pendências para hospedagem e uso de dados reais

- Definir hospedagem e domínio, ativar TLS/HSTS, testar cookies Secure e cabeçalhos no proxy real e validar limitação de tráfego e alertas no perímetro.
- Configurar segredos, persistência protegida das chaves de criptografia, backups cifrados com retenção, restauração de banco e chaves e medição real de RPO, RTO e disponibilidade.
- Habilitar o envio pelo Resend no ambiente de hospedagem, configurar e verificar o remetente e validar entrega, devolução e recuperação com uma caixa de homologação.
- Aprovar o aviso público, inventário e contratos de tratamento, canal de direitos e incidentes, fornecedores e política de retenção. Executar o ensaio de atendimento ao titular e comunicação com os responsáveis reais.
- Verificar no ambiente implantado os controles ASVS/LGPD que dependem da infraestrutura, dos provedores e da governança. Os controles locais exercitados constam na [matriz de evidências](../backend-dotnet/SEGURANCA-LOCAL.md).

A cobrança segue simulada. Domínio próprio de clínica, Mercado Pago, WhatsApp, IA e prontuário pertencem às versões previstas na [especificação](especificacao-modoclinica-1.0.md).
