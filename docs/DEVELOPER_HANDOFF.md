# Desarrollo y operaciones de Bukky

## Arranque desde un clon nuevo

1. Instalar Node.js 22, pnpm 10.17.1 y Docker Compose.
2. Ejecutar `pnpm install --frozen-lockfile` en la raiz.
3. Copiar `booking-system-backend/.env.example` a `.env` dentro del backend y `booking-system-frontend/.env.example` a `.env.local` dentro del frontend. Revisar los ejemplos antes de activar servicios externos.
4. Ejecutar `pnpm local:setup`: PostgreSQL en localhost:5433, migraciones y superadministrador local. Nunca conectar este comando a produccion.
5. En terminales separadas: `pnpm dev:backend` y `pnpm dev:frontend`. Frontend en 3000 y API en 3001/api; mantener ambos origenes coherentes con CORS.

Las credenciales de ejemplo son exclusivamente locales. Las claves AWS, certificados SSH, archivos .env, volcados y contexto privado no forman parte del repositorio. Solicitar acceso al mantenedor mediante el gestor de secretos del equipo.

## Mapa del producto

- Backend NestJS: modulos tenant/business-setup, locations, employees, services, bookings, payment-methods, billing, customers, auth y audit.
- Frontend Next.js App Router: rutas en src/app y componentes/servicios por modulo. El onboarding comparte OnboardingLayout.
- Individual: el propietario es el profesional; equipo: asignaciones explicitas de profesionales. La disponibilidad combina sucursal, horarios y servicios.
- El alta guiada prepara sucursal, apertura, pagos, servicio y disponibilidad antes de abrir reservas. No confundir habilitacion administrativa con configuracion completa o suscripcion vigente.
- Los metodos de pago tienen monedas y opciones propias; el precio puede variar por metodo/opcion. No existe conversion automatica ni cobro por seleccionar un metodo. Las citas guardan una instantanea del precio y datos de pago.
- Suscripciones, planes y limites se validan en backend; los cambios visuales no sustituyen esas reglas.
- Consultar [documentacion tecnica](TECHNICAL.md), [pagos](METODOS_DE_PAGO.md), [onboarding](ONBOARDING_VISUAL.md) y [UI/UX](UI_UX_REFACTOR.md).

## Validacion

`pnpm ci` ejecuta formato, lint, tipos, unidades y compilaciones. Las pruebas PostgreSQL requieren una base aislada; nunca utilizar produccion. `pnpm test:e2e:docker:unix` o `pnpm test:e2e:docker:windows` levanta fixtures y navegador y elimina ese entorno al finalizar.

GitHub Actions valida la version, migraciones, concurrencia, onboarding, modalidades y navegador antes de publicar las imagenes de produccion. Los fallos bloquean la publicacion. Usar migraciones versionadas; synchronize permanece desactivado.

## Produccion y entrega

`.github/workflows/deploy-production.yml` despliega main en AWS Lightsail mediante imagenes GHCR etiquetadas con el SHA completo. El entorno GitHub production contiene variables publicas y secretos SSH/PRODUCTION_ENV_FILE. El archivo de ejemplo esta en ops/aws-lightsail; no copiar sus placeholders a produccion.

Servicios: Caddy, frontend, API, worker y PostgreSQL. El API usa APP_ROLE=api y el worker ejecuta tareas programadas. Revisar healthchecks, logs y SHA despues del despliegue. .current-release registra la ultima entrega exitosa y .previous-release su predecesora. Volver de imagen no revierte automaticamente migraciones: evaluar compatibilidad o restaurar backup.

BILLING_DOCUMENTS_S3_BUCKET habilita el archivado privado y versionado de facturas PDF. Sin esta variable, el backend genera el PDF al descargarlo, pero no conserva una copia en S3. El bucket publico de branding no es adecuado para documentos privados.

## Reinicio autorizado conservando superadministrador

Es una operacion destructiva manual y no forma parte del despliegue automatico. Hacer backup verificado de PostgreSQL, detener API y worker, y ejecutar en /opt/bukky:

`docker compose --env-file .env.production --profile operations run --rm migrate pnpm run db:reset -- --force --allow-production --preserve-superadmin`

El comando exige SUPERADMIN_EMAIL y exactamente una cuenta activa SUPER_ADMIN sin tenant y con password. Conserva su identificador, password y MFA; invalida sesiones y limpia bloqueos temporales. Conserva migraciones, configuracion global y catalogo de planes/precios. Elimina negocios, usuarios restantes, citas, clientes, servicios, sucursales, pagos, suscripciones y actividad operativa en una transaccion. Si falla, revierte todo.

Reiniciar API y worker y verificar: un usuario SUPER_ADMIN, cero tenants/bookings/customers, salud HTTP y acceso administrativo. No elimina objetos S3 ni backups historicos. No publicar volcados ni credenciales en Git.

## Dependencias: revision de entrega del 21/12/2026

Se actualizaron Next.js 16.4.5 y dependencias con alertas criticas/altas. El lockfile es parte de la entrega; usar install --frozen-lockfile. Cron se unifica para que los tipos del scheduler Nest y la aplicacion coincidan. El contenedor Playwright debe mantener la misma version que @playwright/test.

Pendiente de mantenimiento: glob 7, transitivo de ExcelJS > archiver > archiver-utils, tiene una alerta moderada sobre patrones absolutos ignore con llaves en root/cwd. No sustituirlo globalmente por glob 14: cambia su API y puede romper exportaciones. Revisar la actualizacion del padre o una migracion de la exportacion por separado. El resto de alertas de produccion debe comprobarse de nuevo con pnpm audit --prod: el resultado es temporal, no una garantia permanente.
