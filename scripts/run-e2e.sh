#!/usr/bin/env sh
set -eu

COMPOSE_FILE="$(dirname "$0")/../compose.e2e.yaml"
cleanup() {
  exit_code=$?
  if [ "$exit_code" -ne 0 ]; then
    printf '\n=== Diagnóstico automático E2E ===\n'
    docker compose -f "$COMPOSE_FILE" ps --all || true
    docker compose -f "$COMPOSE_FILE" logs --no-color --tail 250 migrate-e2e seed-e2e backend-e2e frontend-e2e gateway-e2e playwright-e2e || true
  fi
  docker compose -f "$COMPOSE_FILE" down --volumes --remove-orphans
  exit "$exit_code"
}
trap cleanup EXIT
# Playwright is a one-shot runner, while migrations and seed are also one-shot
# dependencies. Running everything with --abort-on-container-exit stops the
# stack as soon as the first successful dependency exits. Prepare the isolated
# environment first, then execute Playwright explicitly against it.
docker compose -f "$COMPOSE_FILE" build playwright-e2e
docker compose -f "$COMPOSE_FILE" up --build --detach --wait postgres-e2e migrate-e2e seed-e2e backend-e2e frontend-e2e gateway-e2e
docker compose -f "$COMPOSE_FILE" run --rm --no-deps playwright-e2e
