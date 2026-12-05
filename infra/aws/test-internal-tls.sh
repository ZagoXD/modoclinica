#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "$0")/internal-tls.sh"
api_image=${1:-odonto-dotnet-api}
scratch=$(mktemp -d)
prefix=modo-tls-${scratch##*.}
db="$prefix-db"
api="$prefix-api"
frontend="$prefix-frontend"
cleanup() {
  docker rm -f -v "$frontend" "$api" "$db" >/dev/null 2>&1 || true
  docker network rm "$prefix" >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT

prepare_internal_tls "$scratch/tls" dev
original=$(openssl x509 -noout -fingerprint -in "$scratch/tls/api/server.crt")
prepare_internal_tls "$scratch/tls" dev
[[ $(openssl x509 -noout -fingerprint -in "$scratch/tls/api/server.crt") == "$original" ]]
prepare_internal_tls "$scratch/other" prod
if openssl verify -CAfile "$scratch/other/ca.crt" "$scratch/tls/api/server.crt" >/dev/null 2>&1; then
  echo 'Uma CA de outro ambiente foi aceita.' >&2
  exit 1
fi

docker network create "$prefix" >/dev/null
docker run -d --name "$db" --network "$prefix" --network-alias postgres \
  -e POSTGRES_PASSWORD=test-admin -e POSTGRES_DB=modoclinica postgres:16-alpine >/dev/null
for ((attempt=1; attempt<=30; attempt++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$db" psql -X -U postgres -d modoclinica -v ON_ERROR_STOP=1 -c \
  "CREATE ROLE modo LOGIN PASSWORD 'test-modo'; ALTER DATABASE modoclinica OWNER TO modo;" >/dev/null
configure_postgres_tls "$scratch/tls" "$db"
configure_postgres_tls "$scratch/tls" "$db"
docker exec "$db" psql -X -At -U postgres -d modoclinica -v ON_ERROR_STOP=1 -c \
  "SELECT count(*) FROM pg_hba_file_rules WHERE type='hostnossl' AND auth_method='reject';" | grep -qx 1
docker run -d --name "$api" --network "$prefix" --network-alias api \
  --mount "type=bind,src=$scratch/tls/api/server.key,dst=/tls/server.key,readonly" \
  --mount "type=bind,src=$scratch/tls/api/server.crt,dst=/tls/server.crt,readonly" \
  --mount "type=bind,src=$scratch/tls/ca.crt,dst=/tls/ca.crt,readonly" \
  -e Kestrel__Endpoints__Internal__Url=https://0.0.0.0:8443 \
  -e Kestrel__Endpoints__Internal__Certificate__Path=/tls/server.crt \
  -e Kestrel__Endpoints__Internal__Certificate__KeyPath=/tls/server.key \
  -e 'ConnectionStrings__Odonto=Host=postgres;Database=modoclinica;Username=modo;Password=test-modo;SSL Mode=VerifyFull;Root Certificate=/tls/ca.crt;GSS Encryption Mode=Disable' \
  "$api_image" >/dev/null
docker run -d --name "$frontend" --network "$prefix" \
  --mount "type=bind,src=$scratch/tls/ca.crt,dst=/tls/ca.crt,readonly" \
  -e INTERNAL_API_URL=https://api:8443 -e NODE_OPTIONS=--use-openssl-ca \
  -e SSL_CERT_FILE=/tls/ca.crt -e SSL_CERT_DIR=/tls/empty \
  node:24-alpine sleep 120 >/dev/null
for ((attempt=1; attempt<=30; attempt++)); do
  if docker exec "$frontend" node -e 'fetch(new URL("/health/ready",process.env.INTERNAL_API_URL),{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then break; fi
  sleep 1
done
verify_internal_tls test-modo "$frontend" "$db"
