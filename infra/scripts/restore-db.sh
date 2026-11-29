#!/usr/bin/env bash
set -euo pipefail
BACKUP_FILE="${1:-}"
if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "Usage: $0 <path-to-backup.sql.gz>" >&2
  exit 1
fi
CONTAINER="${PG_CONTAINER:-tripsphere-postgres}"
DB_USER="${POSTGRES_USER:-tripsphere}"
DB_NAME="${POSTGRES_DB:-tripsphere}"

if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi
gunzip -c "${BACKUP_FILE}" | docker exec -i "${CONTAINER}" psql -U "${DB_USER}" -d "${DB_NAME}" -v ON_ERROR_STOP=1 >/dev/null
docker exec "${CONTAINER}" psql -U "${DB_USER}" -d "${DB_NAME}" -c "
  SELECT 'properties' AS table_name, COUNT(*) FROM properties
  UNION ALL SELECT 'room_types', COUNT(*) FROM room_types
  UNION ALL SELECT 'room_inventory', COUNT(*) FROM room_inventory
  UNION ALL SELECT 'reservations', COUNT(*) FROM reservations;
"
echo "[restore] Restore drill verified."
