#!/usr/bin/env bash

# Chamado sob o lock de deploy. Cada host guarda a própria CA no volume cifrado.
prepare_internal_tls() (
  set -euo pipefail
  umask 077
  local dir=$1 environment=$2 workspace name
  install -d -m 0700 "$dir" "$dir/api" "$dir/postgres" "$dir/frontend"
  workspace=$(mktemp -d "$dir/.issue.XXXXXX")
  trap 'rm -rf -- "$workspace"' EXIT

  if [[ ! -e $dir/ca.crt && ! -e $dir/ca.key ]]; then
    openssl req -x509 -newkey rsa:3072 -noenc -sha256 -days 3650 \
      -subj "/CN=Modo Clinica $environment Internal CA" \
      -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
      -addext 'keyUsage=critical,keyCertSign,cRLSign' \
      -keyout "$workspace/ca.key" -out "$workspace/ca.crt" 2>/dev/null
    install -m 0600 "$workspace/ca.key" "$dir/ca.key"
    install -m 0644 "$workspace/ca.crt" "$dir/ca.crt"
  fi
  if ! openssl x509 -checkend 7776000 -noout -in "$dir/ca.crt" >/dev/null; then
    echo "CA interna próxima de expirar ou inválida. Prepare a rotação da confiança." >&2
    return 1
  fi

  for name in api postgres frontend; do
    if [[ -s $dir/$name/server.key ]] &&
       openssl x509 -checkend 2592000 -noout -in "$dir/$name/server.crt" >/dev/null 2>&1 &&
       openssl verify -CAfile "$dir/ca.crt" -verify_hostname "$name" \
         -purpose sslserver "$dir/$name/server.crt" >/dev/null 2>&1 &&
       cmp -s <(openssl pkey -pubout -in "$dir/$name/server.key") \
         <(openssl x509 -pubkey -noout -in "$dir/$name/server.crt"); then
      continue
    fi
    openssl req -new -newkey rsa:2048 -noenc -sha256 -subj "/CN=$name" \
      -keyout "$workspace/$name.key" -out "$workspace/$name.csr" 2>/dev/null
    printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:%s\n' "$name" >"$workspace/server.ext"
    openssl x509 -req -sha256 -days 365 -in "$workspace/$name.csr" \
      -CA "$dir/ca.crt" -CAkey "$dir/ca.key" -extfile "$workspace/server.ext" \
      -out "$workspace/$name.crt" 2>/dev/null
    if [[ $name == api ]]; then chown 1654:1654 "$workspace/$name.key"; fi
    chmod 0644 "$workspace/$name.crt"
    mv -f "$workspace/$name.key" "$dir/$name/server.key"
    mv -f "$workspace/$name.crt" "$dir/$name/server.crt"
  done
)

verify_frontend_origin() {
  local container=${1:-frontend} path=${2:-/api/v1/version}
  docker exec -i "$container" node - "$path" <<'NODE'
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const https = require('node:https');
const path = process.argv[2];
const ca = readFileSync('/tls/ca.crt');
const siteHost = process.env.MODO_SAAS_HOSTS?.split(',')[0];
const headers = siteHost ? { host: siteHost } : {};
function request(options) {
  return new Promise((resolve, reject) => {
    const req = https.get({
      hostname: '127.0.0.1', port: 3443, path, servername: 'frontend', ca, headers, agent: false, ...options
    }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.setTimeout(4000, () => req.destroy(new Error('TLS timeout')));
    req.on('error', reject);
  });
}
(async () => {
  assert.equal(await request({}), 200);
  if (siteHost) {
    assert.equal(await request({ headers: { host: 'unexpected.invalid', 'x-forwarded-host': siteHost } }), 404);
  }
  await assert.rejects(request({ ca: [] }), err =>
    ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN'].includes(err.code));
  await assert.rejects(request({ servername: 'unexpected.invalid' }), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
  if (!existsSync('/tls/origin/allow-http')) {
    await assert.rejects(fetch('http://127.0.0.1:3000', { signal: AbortSignal.timeout(3000) }),
      err => err.cause?.code === 'ECONNREFUSED');
    console.log('Frontend recusou HTTP em claro.');
  }
  console.log('Origem do frontend: HTTPS validado; CA ausente e nome incorreto rejeitados.');
})().catch(err => { console.error(err); process.exitCode = 1; });
NODE
}

configure_postgres_tls() (
  set -euo pipefail
  local dir=$1 postgres=${2:-postgres}
  local staging
  staging=$(docker exec "$postgres" mktemp -d)
  trap 'docker exec "$postgres" rm -rf -- "$staging" >/dev/null' EXIT
  docker cp "$dir/postgres/server.key" "$postgres:$staging/server.key"
  docker cp "$dir/postgres/server.crt" "$postgres:$staging/server.crt"
  docker cp "$dir/ca.crt" "$postgres:$staging/ca.crt"
  docker exec -i "$postgres" sh -s -- "$staging" <<'POSTGRES'
set -eu
staging=$1
setting() { psql -X -At -U postgres -d modoclinica -v ON_ERROR_STOP=1 -c "$1"; }
hba=$(setting 'SHOW hba_file')
data=$(setting 'SHOW data_directory')
install -d -m 0700 -o postgres -g postgres "$data/modo-tls"
cp -p "$hba" "$staging/previous.hba"
cp -p "$data/postgresql.auto.conf" "$staging/previous.conf"

rollback() {
  result=$?
  if [ "$result" -ne 0 ]; then
    cp -p "$staging/previous.hba" "$hba"
    cp -p "$staging/previous.conf" "$data/postgresql.auto.conf"
    for file in server.key server.crt ca.crt; do
      if [ -f "$staging/previous.$file" ]; then
        cp -p "$staging/previous.$file" "$data/modo-tls/$file"
      fi
    done
    setting 'SELECT pg_reload_conf()' >/dev/null
  fi
}
trap rollback EXIT
for file in server.key server.crt ca.crt; do
  target="$data/modo-tls/$file"
  if [ -f "$target" ]; then cp -p "$target" "$staging/previous.$file"; fi
  install -m 0600 -o postgres -g postgres "$staging/$file" "$target"
done

setting "ALTER SYSTEM SET ssl_cert_file = 'modo-tls/server.crt'"
setting "ALTER SYSTEM SET ssl_key_file = 'modo-tls/server.key'"
setting "ALTER SYSTEM SET ssl_min_protocol_version = 'TLSv1.2'"
setting "ALTER SYSTEM SET ssl = 'on'"
rule='hostnossl all all all reject'
if [ "$(head -n 1 "$hba")" != "$rule" ]; then
  { printf '%s\n' "$rule"; cat "$staging/previous.hba"; } > "$hba"
fi
test "$(setting 'SELECT count(*) FROM pg_hba_file_rules WHERE error IS NOT NULL')" = 0
setting 'SELECT pg_reload_conf()' >/dev/null
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if [ "$(setting 'SHOW ssl')" = on ]; then exit 0; fi
  sleep 1
done
echo 'PostgreSQL não ativou TLS.' >&2
exit 1
POSTGRES
)

verify_internal_tls() {
  local db_password=$1 frontend=${2:-frontend} postgres=${3:-postgres}
  docker exec -i "$frontend" node - <<'NODE' || return 1
const assert = require('node:assert/strict');
const https = require('node:https');
const ready = new URL('/health/ready', process.env.INTERNAL_API_URL);
function httpsStatus(options) {
  return new Promise((resolve, reject) => {
    const req = https.get(ready, { agent: false, ...options }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.setTimeout(4000, () => req.destroy(new Error('TLS timeout')));
    req.on('error', reject);
  });
}
(async () => {
  assert.equal(ready.protocol, 'https:');
  assert.equal((await fetch(ready, { signal: AbortSignal.timeout(4000) })).status, 200);
  await assert.rejects(httpsStatus({ ca: [] }), { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' });
  await assert.rejects(httpsStatus({ servername: 'unexpected.invalid' }), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
  await assert.rejects(fetch('http://api:8080/health/ready', {
    signal: AbortSignal.timeout(4000)
  }), err => err.cause?.code === 'ECONNREFUSED');
  console.log('Frontend → API: HTTPS válido; CA ausente, nome incorreto e HTTP rejeitados.');
})().catch(err => { console.error(err); process.exitCode = 1; });
NODE
  docker exec -i -e "PGPASSWORD=$db_password" -e PGCONNECT_TIMEOUT=4 "$postgres" sh -s <<'POSTGRES'
set -eu
export PGSSLROOTCERT="$PGDATA/modo-tls/ca.crt" PGSSLMODE=verify-full PGGSSENCMODE=disable
address='hostaddr=127.0.0.1 dbname=modoclinica user=modo'
connect() { psql -X -At -v ON_ERROR_STOP=1 "host=$1 $address" -c "$2"; }
test "$(connect postgres 'SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()')" = t
if result=$(connect unexpected.invalid 'SELECT 1' 2>&1); then exit 1; fi
printf '%s\n' "$result" | grep -qi 'does not match host name'
if result=$(PGSSLROOTCERT=/dev/null connect postgres 'SELECT 1' 2>&1); then exit 1; fi
printf '%s\n' "$result" | grep -qi 'certificate'
if result=$(PGSSLMODE=disable connect postgres 'SELECT 1' 2>&1); then exit 1; fi
printf '%s\n' "$result" | grep -qi 'pg_hba.conf rejects connection'
unset PGPASSWORD
psql -X -At -U postgres -d modoclinica -v ON_ERROR_STOP=1 -c \
  "SELECT count(*) > 0 AND bool_and(s.ssl) FROM pg_stat_activity a JOIN pg_stat_ssl s USING(pid)
   WHERE a.usename='modo' AND a.client_addr IS NOT NULL" | grep -qx t
echo 'API → PostgreSQL: conexões da aplicação com TLS; CA ausente, nome incorreto e TCP sem TLS rejeitados.'
POSTGRES
}
