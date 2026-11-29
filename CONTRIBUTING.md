# Contributing & Git Collaboration Workflow (Assessment 10)

## Branching Model
- `main`: Protected production branch (requires passing CI checks + 1 CODEOWNER review).
- `develop`: Integration branch for staging releases.
- `feat/<scope>-<short-name>`, `fix/<scope>-<short-name>`, `docs/<short-name>`: Short-lived feature branches.

## Semantic Commit Convention
Use Conventional Commits:
- `feat(holds): enforce ascending inventory_date row locking`
- `fix(pricing): lift JPY city_fee_per_night upper bound to 50000`
- `test(concurrency): add parallel last-room booking race suite`
- `docs(openapi): document cancellation-preview and webhook contracts`

## Release Tagging
Releases are cut from `main` using annotated semantic tags (`git tag -a v1.0.0 -m "Release v1.0.0"`) which automatically trigger `.github/workflows/cd.yml`.
