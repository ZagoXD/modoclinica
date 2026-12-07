#!/usr/bin/env bash
set -euo pipefail
instance=$1
environment=$2
registry=$3
frontend=$4
api=$5
[[ $instance =~ ^i-[0-9a-f]{17}$ ]]
[[ $environment == dev || $environment == prod ]]
[[ $registry =~ ^[0-9]{12}\.dkr\.ecr\.us-east-2\.amazonaws\.com$ ]]
[[ $frontend =~ ^sha256:[0-9a-f]{64}$ && $api =~ ^sha256:[0-9a-f]{64}$ ]]

payload=$(base64 -w0 infra/aws/deploy.sh)
backup=$(base64 -w0 infra/aws/backup.sh)
tls=$(base64 -w0 infra/aws/internal-tls.sh)
origin=$(base64 -w0 infra/aws/frontend-origin.mjs)
script="install -d -m 0700 /opt/modoclinica && printf '%s' '$backup' | base64 -d > /opt/modoclinica/backup.sh && printf '%s' '$tls' | base64 -d > /opt/modoclinica/internal-tls.sh && printf '%s' '$origin' | base64 -d > /opt/modoclinica/frontend-origin.mjs && printf '%s' '$payload' | base64 -d | bash -s -- '$environment' '$registry' '$frontend' '$api'"
parameters=$(jq -cn --arg script "$script" '{commands:[$script],executionTimeout:["600"]}')
id=$(aws ssm send-command --instance-ids "$instance" --document-name AWS-RunShellScript \
  --parameters "$parameters" --query Command.CommandId --output text)
for ((attempt=1; attempt<=110; attempt++)); do
  status=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$instance" --query Status --output text 2>/dev/null) || status=Pending
  case "$status" in
    Success) echo "Systems Manager: $id"; exit 0 ;;
    Failed|Cancelled|TimedOut|Cancelling)
      echo "Systems Manager: $status ($id)" >&2
      exit 1 ;;
  esac
  sleep 6
done
echo "Tempo de implantação excedido ($id)." >&2
exit 1
