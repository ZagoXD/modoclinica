#!/bin/sh
set -eu
dotnet /app/Odonto.Api.dll &
app_pid=$!
printf '%s\n' "$app_pid" >/tmp/odonto-api.pid
wait "$app_pid"
