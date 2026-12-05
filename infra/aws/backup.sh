#!/usr/bin/env bash
set -euo pipefail
umask 077
environment=$1
account=$2
[[ $environment == dev || $environment == prod ]]
[[ $account =~ ^[0-9]{12}$ ]]
[[ $(aws freetier get-account-plan-state --region us-east-2 --query accountPlanType --output text) == FREE ]]
root=${MODO_BACKUP_ROOT:-/opt/modoclinica}
scratch=$(mktemp -d "$root/backup.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
exec 9>"$root/deploy.lock"
flock -w 120 9
stamp=$(date -u +%Y%m%dT%H%M%SZ)
docker exec postgres pg_dump -U postgres -Fc -d modoclinica >"$scratch/database.dump"
tar -czf "$scratch/keys.tgz" -C "$root" keys
(
  cd "$scratch"
  sha256sum database.dump keys.tgz > SHA256SUMS
)

upload() {
  aws s3api put-object --bucket "modoclinica-$account-$environment-$1" --key "daily/$stamp/$2" \
    --body "$scratch/$2" --if-none-match '*' --server-side-encryption AES256 --region us-east-2 >/dev/null
}

upload database database.dump
upload keys keys.tgz
upload database SHA256SUMS
echo "Par banco e chaves armazenado para $environment em $stamp."
