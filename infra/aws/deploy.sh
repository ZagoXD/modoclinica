#!/usr/bin/env bash
set -euo pipefail
umask 077

environment=$1
registry=$2
frontend_digest=$3
api_digest=$4
region=us-east-2
case "$environment" in
  dev) hostname=dev.modoclinica.com ;;
  prod) hostname=modoclinica.com ;;
  *) exit 2 ;;
esac
[[ $registry =~ ^[0-9]{12}\.dkr\.ecr\.us-east-2\.amazonaws\.com$ ]]
[[ $frontend_digest =~ ^sha256:[0-9a-f]{64}$ && $api_digest =~ ^sha256:[0-9a-f]{64}$ ]]
[[ $(aws freetier get-account-plan-state --region "$region" --query accountPlanType --output text) == FREE ]]

root=/opt/modoclinica
test -f "$root/ready"
exec 9>"$root/deploy.lock"
flock -w 120 9
scratch=$(mktemp -d "$root/release.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
export DOCKER_CONFIG="$scratch/docker"
install -d -m 0700 "$DOCKER_CONFIG"

postgres_image=postgres@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d
gateway_image=caddy@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
tunnel_image=cloudflare/cloudflared@sha256:cfe98613e211b393c5dd7dfd7adc4d302a16d87d7601b5f193edf343cc1e0254

parameter() {
  aws ssm get-parameter --region "$region" --with-decryption \
    --name "/modoclinica/$environment/config/$1" --query Parameter.Value --output text
}

db_app=$(parameter db-app)
db_admin=$(parameter db-admin)
gate=$(parameter gateway)
resend=$(parameter resend)
tunnel=$(parameter tunnel)
[[ $db_app =~ ^[0-9a-f]{48}$ && $db_admin =~ ^[0-9a-f]{48}$ && $gate =~ ^[0-9a-f]{48}$ ]]
[[ $resend == re_* && -n $tunnel ]]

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
  "App__PublicOrigin=https://$hostname" "App__KeyPath=/keys" "App__ClinicProvisioning=true" \
  "Mail__Provider=resend" "Mail__ResendApiKey=$resend" 'Mail__From=Modo Clínica <acesso@modoclinica.com>' \
  "ConnectionStrings__Odonto=Host=postgres;Database=modoclinica;Username=modo;Password=$db_app" >"$scratch/api.env"
if [[ $environment == dev ]]; then printf '%s\n' 'Mail__RecipientDomain=resend.dev' >>"$scratch/api.env"; fi
printf '%s\n' "TUNNEL_TOKEN=$tunnel" >"$scratch/tunnel.env"

if ! docker inspect gateway >/dev/null 2>&1; then
  docker pull "$gateway_image" >/dev/null
  gate_hash=$(docker run --rm "$gateway_image" caddy hash-password --plaintext "$gate")
  cat >"$root/Caddyfile" <<CADDY
{
  admin off
  auto_https off
}
:80 {
  basic_auth {
    homologacao $gate_hash
  }
  header Cache-Control "no-store"
  reverse_proxy frontend:3000 {
    header_up -Authorization
  }
}
CADDY
  docker run -d --name gateway --restart unless-stopped --network modo-web "${log_args[@]}" \
    --mount "type=bind,src=$root/Caddyfile,dst=/etc/caddy/Caddyfile,readonly" "$gateway_image" >/dev/null
fi
if ! docker inspect tunnel >/dev/null 2>&1; then
  docker run -d --name tunnel --restart unless-stopped --network modo-web "${log_args[@]}" \
    --env-file "$scratch/tunnel.env" "$tunnel_image" tunnel --no-autoupdate run >/dev/null
fi

aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry" >/dev/null
frontend="$registry/modoclinica/frontend@$frontend_digest"
api="$registry/modoclinica/api@$api_digest"
docker pull "$frontend" >/dev/null
docker pull "$api" >/dev/null

start_release() {
  docker rm -f frontend api >/dev/null 2>&1 || true
  docker create --name api --restart unless-stopped --network modo-data "${log_args[@]}" \
    --env-file "$scratch/api.env" --mount "type=bind,src=$root/keys,dst=/keys" "$1" >/dev/null || return 1
  docker network connect modo-web api || return 1
  docker start api >/dev/null || return 1
  docker run -d --name frontend --restart unless-stopped --network modo-web "${log_args[@]}" \
    -e INTERNAL_API_URL=http://api:8080 -p 127.0.0.1:3000:3000 "$2" >/dev/null
}

smoke() {
  for ((attempt=1; attempt<=45; attempt++)); do
    if curl --fail --silent --max-time 4 http://127.0.0.1:3000/api/v1/version >/dev/null &&
       docker exec frontend node -e 'fetch("http://api:8080/health/ready",{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then return; fi
    sleep 2
  done
  return 1
}

if start_release "$api" "$frontend" && smoke; then
  printf '%s\n%s\n' "$api" "$frontend" >"$scratch/release"
  mv "$scratch/release" "$root/release"
  docker image prune -f >/dev/null
else
  if [[ -f "$root/release" ]]; then
    mapfile -t previous <"$root/release"
    start_release "${previous[0]}" "${previous[1]}"
    smoke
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
systemctl daemon-reload
systemctl enable --now modoclinica-backup.timer
