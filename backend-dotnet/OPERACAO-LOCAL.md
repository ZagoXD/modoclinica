# Operação local da API C#

Execute a partir da raiz do repositório com Docker Desktop e Python disponíveis. O ensaio usa projetos Compose descartáveis com portas locais próprias e dados sintéticos.

- Subir e verificar prontidão com docker compose -f compose.dotnet.yml up -d --build e GET /health/ready. GET /health/live verifica o processo.
- O log da aplicação registra o modelo de rota, status, duração e identificador da requisição. A métrica odonto.request.duration, do medidor OdontoMais.Api, registra duração em milissegundos por rota e status. A trilha de ações fica disponível ao administrador pela API de auditoria. Logs da infraestrutura têm configurações próprias, que devem preservar a mesma política de minimização.
- Executar python backend-dotnet/tools/operation_drill.py para verificar carga e restauração. O script carrega 10 clínicas de teste, cada uma com 5 mil pacientes e 5 mil consultas históricas. Faz leituras e reservas com até 30 operações concorrentes.
- O ensaio de restauração captura pg_dump em memória e restaura em outra instância descartável. Compara clínicas, pacientes, consultas e vínculos da consulta ao paciente no tenant e dentista corretos. As operações são medidas separadamente. O RPO do exercício corresponde ao instante do dump. Em produção, a frequência, proteção, retenção e restauração do banco e das chaves de proteção de dados dependem da infraestrutura e ainda precisam ser validadas.
- Em falha local, inspecionar estado dos serviços com docker compose -f compose.dotnet.yml ps e logs filtrados pelo identificador da requisição. Se a API está viva e o banco indisponível, a prontidão falha. Identidades clínicas, CPF, carteirinha, notas e tokens ficam fora dos logs operacionais.

## Evidência do ensaio de 3 de dezembro de 2026

| Cenário | Resultado medido |
|---|---:|
| Leituras, p95 de 150 requisições | 71,0 ms |
| Reservas, p95 de 30 requisições | 101,4 ms |
| Ensaio de restauração em instância limpa | 5,32 s |
| Registros restaurados | 12 clínicas (10 de carga e 2 seeds), 50.000 pacientes e 50.030 consultas |

As medições são do ambiente local, com dados sintéticos. As metas de disponibilidade e recuperação de produção exigem ensaio no ambiente que vier a ser contratado.
