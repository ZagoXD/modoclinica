#!/usr/bin/env bash
set -euo pipefail
umask 077

environment=$1
registry=$2
frontend_digest=$3
api_digest=$4
region=us-east-2
case "$environment" in
  dev) hostname=dev.modoclinica.com; clinic_provisioning=true ;;
  prod) hostname=modoclinica.com; clinic_provisioning=false ;;
  *) exit 2 ;;
esac
[[ $registry =~ ^[0-9]{12}\.dkr\.ecr\.us-east-2\.amazonaws\.com$ ]]
[[ $frontend_digest =~ ^sha256:[0-9a-f]{64}$ && $api_digest =~ ^sha256:[0-9a-f]{64}$ ]]
[[ $(aws freetier get-account-plan-state --region "$region" --query accountPlanType --output text) == FREE ]]

root=/opt/modoclinica
test -f "$root/ready"
exec 9>"$root/deploy.lock"
flock -w 120 9
source "$root/internal-tls.sh"
scratch=$(mktemp -d "$root/release.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
export DOCKER_CONFIG="$scratch/docker"
install -d -m 0700 "$DOCKER_CONFIG"

postgres_image=postgres@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d
tunnel_image=cloudflare/cloudflared@sha256:cfe98613e211b393c5dd7dfd7adc4d302a16d87d7601b5f193edf343cc1e0254

parameter() {
  aws ssm get-parameter --region "$region" --with-decryption \
    --name "/modoclinica/$environment/config/$1" --query Parameter.Value --output text
}

db_app=$(parameter db-app)
db_admin=$(parameter db-admin)
lettermint=$(parameter lettermint)
tunnel=$(parameter tunnel)
[[ $db_app =~ ^[0-9a-f]{48}$ && $db_admin =~ ^[0-9a-f]{48}$ ]]
[[ $lettermint =~ ^lm_[a-zA-Z0-9]+$ && -n $tunnel ]]
proxy_key=$(openssl rand -hex 32)

log_args=(--log-driver awslogs --log-opt "awslogs-region=$region" --log-opt "awslogs-group=/modoclinica/$environment")
docker network inspect modo-web >/dev/null 2>&1 || docker network create modo-web >/dev/null
docker network inspect modo-data >/dev/null 2>&1 || docker network create --internal modo-data >/dev/null
docker volume create modo-postgres >/dev/null

if ! docker inspect postgres >/dev/null 2>&1; then
  printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_DB=modoclinica\n' "$db_admin" >"$scratch/postgres.env"
  docker run -d --name postgres --restart unless-stopped --network modo-data \
    "${log_args[@]}" --env-file "$scratch/postgres.env" --mount type=volume,src=modo-postgres,dst=/var/lib/postgresql/data \
    "$postgres_image" >/dev/null
fi
for ((attempt=1; attempt<=60; attempt++)); do
  if docker exec postgres pg_isready -h 127.0.0.1 -U postgres -d modoclinica >/dev/null 2>&1; then break; fi
  sleep 2
done
docker exec -i postgres psql -U postgres -d modoclinica -v ON_ERROR_STOP=1 -q >/dev/null <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modo') THEN
    CREATE ROLE modo LOGIN PASSWORD '$db_app';
  END IF;
END \$\$;
ALTER DATABASE modoclinica OWNER TO modo;
REVOKE CONNECT ON DATABASE modoclinica FROM PUBLIC;
SQL

printf '%s\n' "ASPNETCORE_ENVIRONMENT=Production" "Database__ApplyMigrations=true" \
  "App__PublicOrigin=https://$hostname" "App__KeyPath=/keys" "App__ClinicProvisioning=$clinic_provisioning" \
  "App__EdgeProxyKey=$proxy_key" \
  "App__PublicInterest=false" \
  'Kestrel__Endpoints__Internal__Url=https://0.0.0.0:8443' \
  'Kestrel__Endpoints__Internal__Certificate__Path=/tls/server.crt' \
  'Kestrel__Endpoints__Internal__Certificate__KeyPath=/tls/server.key' \
  "Mail__Provider=lettermint" "Mail__LettermintProjectToken=$lettermint" 'Mail__From=Modo Clínica <acesso@modoclinica.com>' \
  'Mail__RecipientDomain=lettermint.dev' \
  "ConnectionStrings__Odonto=Host=postgres;Database=modoclinica;Username=modo;Password=$db_app;SSL Mode=VerifyFull;Root Certificate=/tls/ca.crt;GSS Encryption Mode=Disable" >"$scratch/api.env"
if [[ $environment == dev ]]; then
  printf '%s\n' 'App__PasswordOnlySyntheticDev=true' >>"$scratch/api.env"
else
  printf '%s\n' 'App__RequireMfaForAll=true' >>"$scratch/api.env"
fi
printf '%s\n' "TUNNEL_TOKEN=$tunnel" >"$scratch/tunnel.env"
saas_hosts="$hostname"
if [[ $environment == prod ]]; then saas_hosts="$saas_hosts,www.$hostname"; fi
printf '%s\n' "MODO_EDGE_PROXY_KEY=$proxy_key" "MODO_SAAS_HOSTS=$saas_hosts" >"$scratch/frontend.env"

# Optional environment-specific 2.0 settings. A missing parameter keeps all external effects disabled.
if parameter release-2-0 >"$scratch/release-2-0.json" 2>"$scratch/release-2-0.err"; then
  python3 - "$environment" "$scratch" <<'PY'
import json
import sys
from pathlib import Path

environment, location = sys.argv[1:]
directory = Path(location)
settings = json.loads((directory / "release-2-0.json").read_text())
common = {"App__VerifiedSiteHosts", "App__DomainCnameTarget"}
allowlist = {
    "api": common | ({
        "Billing__CheckoutMode", "Billing__TestAccessToken", "Billing__TestSellerId", "Billing__TestPublicKey",
        "Billing__TestWebhookSecret", "Billing__SimulationRecipient",
        "WhatsApp__HostedSimulationEnabled", "WhatsApp__LinkFixtureClinicId",
        "WhatsApp__LinkFixtureSender", "WhatsApp__LinkFixtureSource",
    } if environment == "dev" else {
        "App__DemoClinicId", "App__DemoSiteHostname", "WhatsApp__ProductionDemoEnabled", "WhatsApp__AccountSid", "WhatsApp__AuthToken",
        "WhatsApp__Sender", "WhatsApp__DemoRecipient", "WhatsApp__Templates__receipt",
        "WhatsApp__Templates__reminder", "WhatsApp__Templates__reschedule", "WhatsApp__Templates__cancellation",
        "Billing__CheckoutMode", "Billing__LiveEnabled", "Billing__LiveAccessToken", "Billing__LiveSellerId",
        "Billing__LivePublicKey", "Billing__LiveWebhookSecret",
    }),
    "frontend": {"MODO_PUBLIC_CLINIC_HOSTS"},
}
if not isinstance(settings, dict) or settings.keys() - allowlist.keys():
    raise SystemExit("Invalid release configuration sections.")
for service, values in settings.items():
    if not isinstance(values, dict) or values.keys() - allowlist[service]:
        raise SystemExit("Invalid release configuration keys.")
    with (directory / f"{service}.env").open("a") as target:
        for name, value in values.items():
            if not isinstance(value, str) or len(value) > 1024 or any(ord(char) < 32 for char in value):
                raise SystemExit("Invalid release configuration value.")
            target.write(f"{name}={value}\n")
PY
  if [[ $environment == prod ]] && grep -qx 'Billing__LiveEnabled=true' "$scratch/api.env"; then
    printf '%s\n' 'MODO_ENABLE_LIVE_CHECKOUT=1' >>"$scratch/frontend.env"
  fi
elif ! grep -q ParameterNotFound "$scratch/release-2-0.err"; then
  echo 'Não foi possível carregar a configuração 2.0.' >&2
  exit 1
fi

if parameter twilio-regulatory >"$scratch/twilio-regulatory.json" 2>"$scratch/twilio-regulatory.err"; then
  python3 - "$scratch" <<'PYWA'
import json
import re
import sys
from pathlib import Path

directory = Path(sys.argv[1])
settings = json.loads((directory / "twilio-regulatory.json").read_text())
if not isinstance(settings, dict):
    raise SystemExit("Invalid regulatory configuration.")
pattern = re.compile(r"TwilioRegulatory__Clinics__[0-9a-f]{32}__(AccountSid|AuthToken|PurchasesEnabled|MaximumProviderMonthlyUsd)")
with (directory / "api.env").open("a") as target:
    for name, value in settings.items():
        if not pattern.fullmatch(name) or not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9_.-]{1,128}", value):
            raise SystemExit("Invalid regulatory configuration key or value.")
        target.write(f"{name}={value}\n")
PYWA
elif ! grep -q ParameterNotFound "$scratch/twilio-regulatory.err"; then
  echo 'Não foi possível carregar a configuração regulatória da Twilio.' >&2
  exit 1
fi

# Domain automation has an independent secret so old releases can roll back.
if [[ $environment == prod ]]; then
  if parameter cloudflare-domains >"$scratch/cloudflare-domains.json" 2>"$scratch/cloudflare-domains.err"; then
    python3 - "$scratch" <<'PYCF'
import json
import sys
from pathlib import Path

scratch = Path(sys.argv[1])
settings = json.loads((scratch / "cloudflare-domains.json").read_text())
required = {"Cloudflare__AccountId", "Cloudflare__SaasZoneId", "Cloudflare__ApiToken", "Cloudflare__CnameTarget"}
optional = {"Cloudflare__PilotHost", "Cloudflare__RegistrarToken", "Cloudflare__MaximumRegistrationUsd"}
if not isinstance(settings, dict) or not required <= settings.keys() or settings.keys() - required - optional:
    raise SystemExit("Invalid Cloudflare configuration keys.")
with (scratch / "api.env").open("a") as target:
    for name, value in settings.items():
        if not isinstance(value, str) or not value or len(value) > 1024 or any(ord(char) < 32 for char in value):
            raise SystemExit("Invalid Cloudflare configuration value.")
        target.write(f"{name}={value}\n")
with (scratch / "frontend.env").open("a") as target:
    target.write("MODO_DYNAMIC_CLINIC_HOSTS=1\n")
PYCF
  elif ! grep -q ParameterNotFound "$scratch/cloudflare-domains.err"; then
    echo 'Não foi possível carregar a configuração de domínios.' >&2
    exit 1
  fi
fi

aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry" >/dev/null
frontend="$registry/modoclinica/frontend@$frontend_digest"
api="$registry/modoclinica/api@$api_digest"
docker pull "$frontend" >/dev/null
docker pull "$api" >/dev/null

tls_dir="$root/tls"
prepare_internal_tls "$tls_dir" "$environment"
configure_postgres_tls "$tls_dir"

start_tunnel() {
  docker run -d --name tunnel --restart unless-stopped --network modo-web "${log_args[@]}" \
    --mount "type=bind,src=$tls_dir/ca.crt,dst=/etc/cloudflared/origin-ca.crt,readonly" \
    --env-file "$scratch/tunnel.env" "$tunnel_image" tunnel --no-autoupdate run >/dev/null
}

if docker inspect tunnel >/dev/null 2>&1; then
  mounted_ca=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/etc/cloudflared/origin-ca.crt"}}{{.Source}}{{end}}{{end}}' tunnel)
  if [[ $mounted_ca != "$tls_dir/ca.crt" ]]; then
    docker pull "$tunnel_image" >/dev/null
    docker rename tunnel tunnel-before-origin-tls
    docker stop --time 10 tunnel-before-origin-tls >/dev/null
    if start_tunnel; then
      docker rm tunnel-before-origin-tls >/dev/null
    else
      docker rm -f tunnel >/dev/null 2>&1 || true
      docker rename tunnel-before-origin-tls tunnel
      docker start tunnel >/dev/null
      exit 1
    fi
  fi
else
  start_tunnel
fi

start_release() {
  docker rm -f frontend api >/dev/null 2>&1 || true
  docker create --name api --restart unless-stopped --network modo-data "${log_args[@]}" \
    --env-file "$3" --mount "type=bind,src=$root/keys,dst=/keys" \
    --mount "type=bind,src=$tls_dir/api/server.key,dst=/tls/server.key,readonly" \
    --mount "type=bind,src=$tls_dir/api/server.crt,dst=/tls/server.crt,readonly" \
    --mount "type=bind,src=$tls_dir/ca.crt,dst=/tls/ca.crt,readonly" "$1" >/dev/null || return 1
  docker network connect modo-web api || return 1
  docker start api >/dev/null || return 1
  docker run -d --name frontend --restart unless-stopped --network modo-web "${log_args[@]}" \
    --env-file "$4" \
    --mount "type=bind,src=$tls_dir/ca.crt,dst=/tls/ca.crt,readonly" \
    --mount "type=bind,src=$tls_dir/frontend,dst=/tls/origin,readonly" \
    --mount "type=bind,src=$root/frontend-origin.mjs,dst=/app/frontend-origin.mjs,readonly" \
    -e INTERNAL_API_URL=https://api:8443 -e NODE_OPTIONS=--use-openssl-ca \
    -e SSL_CERT_FILE=/tls/ca.crt -e SSL_CERT_DIR=/tls/empty \
    -e NODE_ENV=production -e MODO_DISABLE_PUBLIC_INTEREST=1 \
    -p 127.0.0.1:3443:3443 "$2" node /app/frontend-origin.mjs >/dev/null
}

smoke() {
  for ((attempt=1; attempt<=45; attempt++)); do
    if curl --fail --silent --max-time 4 --cacert "$tls_dir/ca.crt" --resolve frontend:3443:127.0.0.1 \
         --header "Host: $hostname" \
         https://frontend:3443/api/v1/version >/dev/null &&
       docker exec frontend node -e 'fetch(new URL("/health/ready",process.env.INTERNAL_API_URL),{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then return; fi
    sleep 2
  done
  return 1
}

can_restore=false
if [[ -f "$root/release" ]] &&
   docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' api >"$scratch/previous-api.env" &&
   docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' frontend >"$scratch/previous-frontend.env"; then
  can_restore=true
fi

if start_release "$api" "$frontend" "$scratch/api.env" "$scratch/frontend.env" &&
   smoke && verify_internal_tls "$db_app" &&
   verify_frontend_origin; then
  printf '%s\n%s\n' "$api" "$frontend" >"$scratch/release"
  mv "$scratch/release" "$root/release"
  docker image prune -f >/dev/null
else
  if [[ "$can_restore" == true ]]; then
    mapfile -t previous <"$root/release"
    start_release "${previous[0]}" "${previous[1]}" "$scratch/previous-api.env" "$scratch/previous-frontend.env"
    smoke
    verify_internal_tls "$db_app"
    verify_frontend_origin
    echo "Versão anterior restaurada."
  fi
  exit 1
fi
echo "Release implantado em $environment e smoke aprovado."

account=${registry%%.*}
cat >/etc/systemd/system/modoclinica-backup.service <<UNIT
[Unit]
Description=Backup cifrado da Modo Clínica
After=docker.service
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/modoclinica/backup.sh $environment $account
UNIT
cat >/etc/systemd/system/modoclinica-backup.timer <<'UNIT'
[Unit]
Description=Backup diário da Modo Clínica
[Timer]
OnCalendar=*-*-* 04:15:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
cat >/etc/systemd/system/modoclinica-retention.service <<'UNIT'
[Unit]
Description=Expurgo de dados temporários da Modo Clínica
After=docker.service
[Service]
Type=oneshot
ExecStart=/usr/bin/docker exec postgres psql -X -U postgres -d modoclinica -v ON_ERROR_STOP=1 -q -c "SET ROLE modo; SELECT odonto.purge_transient_data(now());"
UNIT
cat >/etc/systemd/system/modoclinica-retention.timer <<'UNIT'
[Unit]
Description=Expurgo periódico de dados temporários da Modo Clínica
[Timer]
OnCalendar=*-*-* *:00/15:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now modoclinica-backup.timer
systemctl start modoclinica-retention.service
systemctl enable --now modoclinica-retention.timer
