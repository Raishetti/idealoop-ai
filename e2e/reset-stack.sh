#!/usr/bin/env bash
# Recreates the demo database, migrates, seeds and (re)starts the API and the built frontend for E2E runs.
# TEST ENVIRONMENT ONLY: the scripted AI provider is enabled (ALLOW_FAKE_PROVIDER=true).
# Usage: e2e/reset-stack.sh <env-file>   (the env file holds DATABASE_URL, JWT_ACCESS_SECRET, SEED_DEMO_PASSWORD, ...)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${1:?env file required}"
set -a; . "$ENV_FILE"; set +a
ADMIN_URL="${DATABASE_URL%/*}/postgres"
DB_NAME="${DATABASE_URL##*/}"

pkill -f "node dist/main.js" || true
psql "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS $DB_NAME" -c "CREATE DATABASE $DB_NAME"
psql "$DATABASE_URL" -qc "CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS pgcrypto;"

cd "$ROOT/backend"
npm run build >/dev/null
node dist/database/migrate.js
node dist/database/seed/index.js | tail -3
nohup node dist/main.js > /tmp/api.log 2>&1 &

cd "$ROOT/frontend"
npx vite build >/dev/null
pgrep -f "vite preview" >/dev/null || nohup npx vite preview --port 4173 --strictPort > /tmp/fe.log 2>&1 &

for _ in $(seq 1 30); do curl -sf localhost:3000/api/v1/health >/dev/null && break; sleep 1; done
curl -sf localhost:3000/api/v1/health && echo
