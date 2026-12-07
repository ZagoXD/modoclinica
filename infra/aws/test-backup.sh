#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/backup.sh"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
export MODO_BACKUP_ROOT="$scratch/runtime"
export TEST_BUCKETS="$scratch/buckets"
mkdir -p "$scratch/bin" "$MODO_BACKUP_ROOT/keys"
printf 'synthetic key\n' > "$MODO_BACKUP_ROOT/keys/demo.xml"
export PATH="$scratch/bin:$PATH"

cat > "$scratch/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
set -eu
[[ $* == 'exec postgres pg_dump -U postgres -Fc -d modoclinica' ]]
printf 'synthetic database\n'
DOCKER
cat > "$scratch/bin/aws" <<'AWS'
#!/usr/bin/env bash
set -eu
if [[ $1 == freetier ]]; then
  printf '%s\n' "${TEST_PLAN:-FREE}"
  exit
fi
[[ $1 == s3api && $2 == put-object && $3 == --bucket && $5 == --key && $7 == --body ]]
[[ $9 == --if-none-match && ${10} == '*' && ${11} == --server-side-encryption && ${12} == AES256 ]]
[[ $8 == */"${6##*/}" ]]
[[ "${FAIL_STAGE:-}" != "${4##*-}" ]]
destination="$TEST_BUCKETS/${4##*-}/$6"
[[ ! -e $destination ]]
mkdir -p "$(dirname "$destination")"
cp "$8" "$destination"
AWS
chmod +x "$scratch/bin/docker" "$scratch/bin/aws"

account=123456789012
if TEST_PLAN=PAID bash "$script" dev "$account"; then
  echo 'Backup accepted a paid plan.' >&2
  exit 1
fi
[[ ! -e $TEST_BUCKETS ]]

if FAIL_STAGE=keys bash "$script" dev "$account"; then
  echo 'Backup failed to report an incomplete upload.' >&2
  exit 1
fi
[[ $(find "$TEST_BUCKETS" -name database.dump | wc -l) -eq 1 ]]
[[ -z $(find "$TEST_BUCKETS" -name SHA256SUMS) ]]

export TEST_BUCKETS="$scratch/success"
bash "$script" dev "$account"
manifest=$(find "$TEST_BUCKETS/database" -name SHA256SUMS)
cp "$(find "$TEST_BUCKETS/keys" -name keys.tgz)" "$(dirname "$manifest")"
cd "$(dirname "$manifest")"
sha256sum --check --strict SHA256SUMS
printf 'changed\n' >> keys.tgz
if sha256sum --check --strict --status SHA256SUMS; then
  echo 'Checksum accepted an altered key archive.' >&2
  exit 1
fi
