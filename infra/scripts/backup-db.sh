#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
CONTAINER="${PG_CONTAINER:-tripsphere-postgres}"
DB_USER="${POSTGRES_USER:-tripsphere}"
DB_NAME="${POSTGRES_DB:-tripsphere}"
OUT_FILE="${BACKUP_DIR}/tripsphere_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
echo "[backup] Dumping ${DB_NAME} from ${CONTAINER} -> ${OUT_FILE}"
docker exec "${CONTAINER}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --clean --if-exists | gzip -9 > "${OUT_FILE}"
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"
ls -1t "${BACKUP_DIR}"/tripsphere_*.sql.gz | tail -n +15 | xargs -r rm -f
echo "[backup] Completed: $(cat "${OUT_FILE}.sha256")"
