# Operação local da API C#

Execute a partir da raiz do repositório com Docker Desktop e Python disponíveis. O ensaio usa projetos Compose descartáveis com portas locais próprias e dados sintéticos.

- Subir com `docker compose up -d --build` e verificar prontidão em `GET /health/ready`. `GET /health/live` verifica o processo.
- O log da aplicação registra o modelo de rota, status, duração e identificador da requisição. A métrica modoclinica.request.duration, do medidor ModoClinica.Api, registra duração em milissegundos por rota e status. A trilha de ações fica disponível ao administrador pela API de auditoria. Logs da infraestrutura têm configurações próprias, que devem preservar a mesma política de minimização.
- Executar python backend-dotnet/tools/operation_drill.py para verificar carga e restauração. O script carrega 10 clínicas de teste, cada uma com 5 mil pacientes e 5 mil consultas históricas. Faz leituras e reservas com até 30 operações concorrentes.
- O ensaio de restauração captura pg_dump em memória e restaura em outra instância descartável. Compara clínicas, pacientes, consultas e vínculos da consulta ao paciente no tenant e dentista corretos. As operações são medidas separadamente. O RPO do exercício corresponde ao instante do dump. Em produção, a frequência, proteção, retenção e restauração do banco e das chaves de proteção de dados dependem da infraestrutura e ainda precisam ser validadas.
- Em falha local, inspecionar estado dos serviços com `docker compose ps` e filtrar logs pelo identificador da requisição. O ensaio para o PostgreSQL descartável e confirma prontidão 503, processo vivo, log sanitizado e retorno da prontidão após reiniciar o banco.

## Evidência do ensaio de 4 de dezembro de 2026

| Cenário | Resultado medido |
|---|---:|
| Leituras, p95 de 150 requisições | 78,7 ms |
| Reservas, p95 de 30 requisições | 129,7 ms |
| Ensaio de restauração em instância limpa | 8,56 s |
| Registros restaurados | 12 clínicas, 50.002 pacientes e 50.032 consultas |
| Falha de prontidão, diagnóstico e retorno | HTTP 503 e depois HTTP 200 em 11,88 s |

As medições são do ambiente local, com dados sintéticos. As metas de disponibilidade e recuperação de produção exigem ensaio no ambiente que vier a ser contratado.
