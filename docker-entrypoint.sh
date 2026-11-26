#!/bin/sh
# Hosts mount the data volume as root, while the app runs as the unprivileged
# `node` user. Fix ownership of the data directory once, then drop privileges.
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p /app/data
  chown -R node:node /app/data 2>/dev/null || true
  exec gosu node "$@"
fi
exec "$@"
