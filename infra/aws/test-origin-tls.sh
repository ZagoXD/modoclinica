#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
source "$dir/internal-tls.sh"
image=$1
scratch=$(mktemp -d)
container=modo-origin-tls-${scratch##*.}
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT

prepare_internal_tls "$scratch/tls" dev
touch "$scratch/tls/frontend/allow-http"
docker run -d --name "$container" \
  --mount "type=bind,src=$scratch/tls/frontend,dst=/tls/origin,readonly" \
  --mount "type=bind,src=$scratch/tls/ca.crt,dst=/tls/ca.crt,readonly" \
  --mount "type=bind,src=$dir/frontend-origin.mjs,dst=/app/frontend-origin.mjs,readonly" \
  -e NODE_ENV=production -e MODO_SAAS_HOSTS=dev.modoclinica.com "$image" node /app/frontend-origin.mjs >/dev/null

wait_for_https() {
  for ((attempt=1; attempt<=30; attempt++)); do
    if docker exec "$container" node -e 'const req=require("node:https").get({hostname:"127.0.0.1",port:3443,
      servername:"frontend",path:"/login",headers:{host:process.env.MODO_SAAS_HOSTS},
      ca:require("node:fs").readFileSync("/tls/ca.crt")},r=>process.exit(r.statusCode===200?0:1));
      req.on("error",()=>process.exit(1));req.setTimeout(3000,()=>req.destroy());'; then
      return 0
    fi
    sleep 1
  done
  docker logs "$container" >&2
  return 1
}

wait_for_https
verify_frontend_origin "$container" /login
docker exec "$container" node -e 'const req=require("node:http").get({hostname:"127.0.0.1",port:3000,path:"/login",
  headers:{host:process.env.MODO_SAAS_HOSTS}},r=>{r.resume();process.exitCode=r.statusCode===200?0:1});
  req.on("error",()=>{process.exitCode=1});req.setTimeout(3000,()=>req.destroy());'

rm "$scratch/tls/frontend/allow-http"
docker restart --time 2 "$container" >/dev/null
wait_for_https
verify_frontend_origin "$container" /login
