$ErrorActionPreference = 'Stop'
$composeFile = Join-Path $PSScriptRoot '..\compose.e2e.yaml'
$exitCode = 1

try {
  # `playwright-e2e` is executed with `compose run`, so it is not part of the
  # dependency graph built by `up`. Build it explicitly to ensure every run
  # uses the current specs and Playwright configuration instead of a stale image.
  docker compose -f $composeFile build playwright-e2e
  if ($LASTEXITCODE -ne 0) {
    throw "No fue posible construir el ejecutor Playwright E2E."
  }

  docker compose -f $composeFile up --build --detach --wait postgres-e2e migrate-e2e seed-e2e backend-e2e frontend-e2e gateway-e2e
  if ($LASTEXITCODE -ne 0) {
    throw "No fue posible preparar el entorno E2E."
  }

  docker compose -f $composeFile run --rm --no-deps playwright-e2e
  $exitCode = $LASTEXITCODE

  if ($exitCode -ne 0) {
    Write-Host "`n=== Diagnóstico automático E2E ===" -ForegroundColor Yellow
    docker compose -f $composeFile ps --all
    docker compose -f $composeFile logs --no-color --tail 250 migrate-e2e seed-e2e backend-e2e frontend-e2e gateway-e2e playwright-e2e
  }
}
finally {
  docker compose -f $composeFile down --volumes --remove-orphans
}

exit $exitCode
