#!/bin/sh
set -eu
: "${HOST:=0.0.0.0}"
: "${PORT:=5190}"
case "$HOST" in ''|*[!a-zA-Z0-9.-]*) echo 'HOST must be an IPv4 address or hostname.' >&2; exit 1;; esac
case "$PORT" in ''|*[!0-9]*) echo 'PORT must be an integer from 1024 to 65535.' >&2; exit 1;; esac
if [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ]; then
  echo 'PORT must be an integer from 1024 to 65535.' >&2
  exit 1
fi
export HOST PORT
envsubst '${HOST} ${PORT}' < /etc/nginx/templates/nginx.conf.template > /tmp/nginx.conf
nginx -t -c /tmp/nginx.conf
exec nginx -c /tmp/nginx.conf -g 'daemon off;'
