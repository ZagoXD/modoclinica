# Recuperação da hospedagem AWS

## Metas da homologação sintética

| Indicador | Meta | Medição |
| --- | --- | --- |
| RPO | Até 26 horas enquanto o timer estiver saudável | Diferença entre o incidente e o timestamp do último par completo anterior ao incidente. O intervalo diário de 24 horas tem margem de duas horas para atraso e diagnóstico. |
| RTO | Até 60 minutos para restaurar e validar um par sintético em destino isolado com host e credenciais disponíveis | Tempo desde o início da recuperação, incluindo download, validação de integridade, restauração e teste funcional. |
| Retenção | 14 dias para os pares de homologação | Política de lifecycle do S3 por bucket. O plano Free e a validade da conta condicionam a disponibilidade. |

As metas valem para o volume sintético atual. Uma execução perdida pode exceder o RPO. Recriar infraestrutura, obter acesso de emergência ou recuperar um volume de produção maior exige um ensaio separado. [Arquitetura AWS](../infra/aws/README.md)

## Responsabilidades

- A operação AWS verifica o timer e o último backup após a janela de 04:15 UTC, investiga falhas e coordena a restauração. O registro fica no ticket restrito do incidente.
- A pessoa autorizada para recuperação lê os objetos via credencial temporária. A instância usa sua própria role para gravar e a operação solicita a elevação de acesso para leitura apenas pelo tempo do ensaio.
- O responsável pelo projeto autoriza a retomada após o smoke. Para dados reais, registrar titulares desses papéis, suplência e acesso de emergência antes da abertura.

## Procedimento

1. Registrar o ambiente, a hora de referência e a versão implantada. Consultar `systemctl status modoclinica-backup.timer` e `journalctl -u modoclinica-backup.service`. Se a última execução falhou, preservar a evidência e avaliar a idade do par anterior.
2. Com acesso de leitura autorizado, escolher um diretório `daily/<timestamp UTC>/` com `SHA256SUMS` no bucket do banco. A publicação do manifesto ocorre após as duas gravações. Baixar `database.dump` desse diretório no bucket do banco e `keys.tgz` do mesmo diretório no bucket de chaves.
3. Em diretório temporário restrito, executar `sha256sum --check --strict SHA256SUMS`. Se o manifesto faltar, um objeto faltar ou o hash divergir, usar o par íntegro imediatamente anterior. Pares gerados antes da adoção do manifesto servem como evidência histórica do ensaio de homologação.
4. Restaurar o dump com `pg_restore --exit-on-error --no-owner --no-acl` numa instância PostgreSQL isolada, da mesma versão principal, em um volume novo. Extrair as chaves em volume separado com permissões restritas e montar na API da versão verificada. Usar rede interna descartável, sem túnel, portas públicas, cron de backup ou configuração de envio real.
5. Conferir migrações, contagens e vínculos. Com amostra sintética existente no snapshot, provar leitura de dado protegido ou MFA com as chaves restauradas e conferir escopo por clínica e dentista. Medir RPO e RTO. Em ambiente destinado a dados reais, reexecutar as exclusões e restrições registradas após o snapshot antes de abrir tráfego.
6. Encerrar a instância isolada e remover seus volumes, tar, dump e manifesto temporários. Registrar início e fim, resultado dos testes, responsável, decisão de retomada e limpeza sem anexar segredos ou dados.

## Custódia e rotação

O key ring ativo fica no volume cifrado da instância e sua cópia em bucket distinto do banco. Preservar as chaves antigas enquanto houver dados ou backups que dependam delas. Após rotação, conferir leitura de uma amostra antiga e outra nova antes de aposentar chaves. A recuperação usa o par da mesma captura. Se houver suspeita de comprometimento, tratar o acesso ao par como incidente e coordenar a rotação com a operação. [Arquitetura e evidências](homologacao-aws-1.0.md)
