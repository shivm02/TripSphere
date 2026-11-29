# Production Deployment, TLS, Backups & Monitoring Runbook (Assessment 14)

## 1. Environment Separation
| Environment | Compose Files | Database Exposure | TLS |
| :--- | :--- | :--- | :--- |
| **Local Dev** | `docker-compose.yml` | Host-mapped `${POSTGRES_PORT:-5432}` | HTTP localhost |
| **Staging** | `docker-compose.yml` + `docker-compose.staging.yml` | Private Docker network only (`ports: []`) | Upstream ingress |
| **Production** | `docker-compose.yml` + `docker-compose.prod.yml` | Isolated `internal: true` `internal-data` network | Automatic HTTPS via Caddy 2.8 (`infra/caddy/Caddyfile`) with HSTS |

## 2. Production Launch Commands
```bash
cp .env.example .env
# Populate strong 64-char secrets for JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, PAYMENT_WEBHOOK_SECRET, POSTGRES_PASSWORD
export TRIPSHERE_DOMAIN=tripsphere.yourdomain.com
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

## 3. Backup & Restore Drill Verification
```bash
# Create compressed logical backup with SHA-256 digest (retains last 14 snapshots)
bash infra/scripts/backup-db.sh

# Verify checksum and execute restore drill + row-count verification
bash infra/scripts/restore-db.sh ./backups/tripsphere_<TIMESTAMP>.sql.gz
```

## 4. Observability & Alerts
- **Liveness**: `GET /health/live`
- **Readiness**: `GET /health/ready` (verifies PostgreSQL, Redis, and FastAPI)
- **Metrics**: Prometheus scrape targets configured in `infra/monitoring/prometheus.yml` (`/metrics` on API & FastAPI).
