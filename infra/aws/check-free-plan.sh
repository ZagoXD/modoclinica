#!/usr/bin/env bash
set -euo pipefail
state=$(aws freetier get-account-plan-state --query '[accountPlanType,accountPlanStatus]' --output text)
if [[ $state != $'FREE\tACTIVE' ]]; then
  echo 'O plano AWS Free precisa estar ativo.' >&2
  exit 1
fi
