#!/usr/bin/env bash
set -euo pipefail
API_BASE="${API_BASE:-http://localhost:4000}"
WEB_BASE="${WEB_BASE:-http://localhost:3000}"
PY_BASE="${PY_BASE:-http://localhost:8000}"

curl -fsS "${API_BASE}/health/live" | grep -q '"status":"ok"'
curl -fsS "${API_BASE}/health/ready" | grep -q '"status":"ready"'
curl -fsS "${PY_BASE}/health" | grep -q '"status":"ok"'
curl -fsS "${API_BASE}/api/v1/search?destination=Kyoto" | grep -q '"properties"'
curl -fsS "${WEB_BASE}/" | grep -q "TripSphere"
echo "[smoke] All TripSphere services healthy."
