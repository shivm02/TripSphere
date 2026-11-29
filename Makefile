.PHONY: up down logs migrate seed test-python test-api test-web backup smoke

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

migrate:
	docker compose exec api node dist/db/migrate.js

seed:
	docker compose exec api node dist/db/seed.js

test-python:
	docker compose exec pricing-search pytest -v

test-api:
	docker compose exec api npm test

test-web:
	docker compose exec web npm test

backup:
	bash infra/scripts/backup-db.sh

smoke:
	bash infra/scripts/smoke-test.sh
