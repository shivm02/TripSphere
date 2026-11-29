#!/bin/sh
set -e
if [ "$1" = "node" ] && [ "$2" = "dist/server.js" ]; then
  echo "[tripsphere-api] Running idempotent migrations..."
  node dist/db/migrate.js
  echo "[tripsphere-api] Running idempotent seed..."
  node dist/db/seed.js
fi
exec "$@"
