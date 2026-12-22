# Bukky Booking: estructura técnica y funcionamiento

Este documento describe el sistema que existe en el repositorio. La fuente de verdad ejecutable sigue siendo el código y las migraciones.

## Visión general

Bukky es un SaaS multiempresa para negocios de servicios. Cada tenant administra profesionales, servicios, horarios y reservas; los clientes finales reservan y reprograman desde flujos públicos.

```text
Navegador
   │
   ├── Next.js 16 / React 19
   │       │ REST + cookies + CSRF
   │       ▼
   └── NestJS 11
           ├── PostgreSQL / TypeORM
           ├── S3: logos, favicon y avatares
           ├── Resend: email transaccional
           ├── Turnstile: protección anti-bot
```

El monorepo usa pnpm workspaces:

- `booking-system-frontend`: aplicación Next.js.
- `booking-system-backend`: API, reglas de negocio, worker y migraciones.
- `ops/aws-lightsail`: infraestructura operativa de producción.
- `performance`: pruebas de carga y flujos críticos.
- `.github/workflows`: validación y entrega continua.

## Frontend

El frontend usa App Router y genera un artefacto `standalone` para Docker. La mayor parte de las pantallas de negocio son componentes cliente que consumen la API REST.

Rutas principales:

| Ruta                                                       | Función                                     |
| ---------------------------------------------------------- | ------------------------------------------- |
| `/`                                                        | Inicio de sesión                            |
| `/activate-account`, `/forgot-password`, `/reset-password` | Acceso y recuperación                       |
| `/book/[tenantSlug]`                                       | Reserva pública                             |
| `/bookings/manage/[token]`                                 | Consulta y reprogramación pública           |
| `/dashboard`                                               | Resumen de operación                        |
| `/bookings`                                                | Gestión y calendario de reservas            |
| `/services`, `/employees`                                  | Catálogo y profesionales                    |
| `/reports`, `/audit-logs`                                  | Reportes y auditoría                        |
| `/billing`, `/billing/invoices/[id]`                       | Plan, consumo, cobros y documentos internos |
| `/settings`, `/profile`                                    | Negocio, branding, seguridad y perfil       |
| `/tenants`, `/users`                                       | Superadministración                         |

Los módulos de interfaz están en `booking-system-frontend/src/modules`. `AuthContext` mantiene el access token en memoria y recupera la sesión mediante la cookie HttpOnly de refresh. El cliente HTTP añade el token y el header CSRF cuando corresponde.

Las variables `NEXT_PUBLIC_*` se incorporan durante la construcción de la imagen; cambiar la URL pública o Turnstile exige reconstruir el frontend.

## Backend y módulos

La API usa el prefijo `/api`. Swagger existe solamente en desarrollo en `/api/docs`.

| Módulo            | Responsabilidad                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `auth`            | Login, refresh, logout, bloqueo por intentos, MFA TOTP, sesiones, activación, recuperación y onboarding      |
| `tenant`          | Negocios/tenants, perfil propio y administración global                                                      |
| `users`           | Administradores de tenant e invitaciones                                                                     |
| `services`        | Servicios, precio, duración, capacidad, estado y asignación a profesionales                                  |
| `employees`       | Profesionales y avatares                                                                                     |
| `bookings`        | Disponibilidad, horarios, descansos, ausencias, reservas y reprogramaciones                                  |
| `tenant-settings` | Configuración pública, tema, branding y assets S3                                                            |
| `notifications`   | Plantillas, ICS, vista previa de correo y entrega mediante Resend                                            |
| `reminders`       | Programación, reclamo, reintentos y recuperación de recordatorios                                            |
| `dashboard`       | Métricas resumidas por rol/tenant                                                                            |
| `reports`         | KPIs y exportación Excel                                                                                     |
| `audit`           | Trazabilidad de acciones administrativas                                                                     |
| `billing`         | Planes versionados, suscripciones, entitlements, documentos internos, pagos manuales, renovaciones y alertas |
| `health`          | Liveness HTTP en `/api/health`                                                                               |
| `common`          | Guards, decorators, filtros, interceptores y utilidades compartidas                                          |

## Datos y aislamiento multiempresa

PostgreSQL es la fuente de verdad. TypeORM tiene `synchronize: false`; todo cambio de esquema debe ser una migración versionada.

Entidades principales:

- `Tenant`, `TenantSetting` y `PlatformSetting`.
- `User`, `AuthSession`, `AuthMfaChallenge`, `UserAccessToken` y `UserOnboardingProgress`.
- `Service` y `Employee`.
- `EmployeeScheduleRule`, `EmployeeScheduleBreak` y `EmployeeTimeOff`.
- `Booking` y `BookingItem`.
- `BookingReminder`.
- `AuditLog`.

Los usuarios tienen roles `SUPER_ADMIN` o `TENANT_ADMIN`. Los servicios filtran por `tenant_id`; un administrador de tenant no debe poder leer ni modificar registros de otro negocio. Las restricciones e índices críticos viven también en PostgreSQL para que la integridad no dependa solo del frontend.

## Flujo de reserva

1. El cliente abre `/book/[tenantSlug]`.
2. Consulta configuración pública, servicios, profesionales elegibles y disponibilidad.
3. Selecciona servicios, profesional, fecha y hora.
4. El backend vuelve a calcular duración, precio y capacidad; no confía en totales enviados por el navegador.
5. PostgreSQL valida solapes y persiste la reserva y sus snapshots de servicio.
6. Se generan emails diferentes para cliente y profesional.
7. El cliente recibe un token opaco para consultar o reprogramar sin crear una cuenta.

Los estados actuales son `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED` y `NO_SHOW`. Las citas canceladas liberan capacidad. La reserva pública y la reprogramación aceptan `Idempotency-Key`.

## Autenticación y seguridad

- Passwords con Argon2.
- Access JWT corto mantenido en memoria por el frontend.
- Refresh token rotado y almacenado como hash en una sesión de base de datos.
- Cookie refresh `HttpOnly`, `Secure` en producción y restringida a `/api/auth`.
- Double-submit CSRF para operaciones autenticadas.
- MFA TOTP y códigos de recuperación.
- Revocación individual, cierre de otras sesiones y `logout-all`.
- Rate limiting global y bloqueo temporal por intentos fallidos.
- Turnstile opcional para login, reserva y reprogramación pública.
- Helmet, CORS explícito y validación Zod/class-validator.

Los secretos nunca deben incluirse en Git. Producción los recibe mediante el secret `PRODUCTION_ENV_FILE` de GitHub.

## Assets y correo

El backend sube branding y avatares a un bucket S3 dedicado. Solo la lectura de esos objetos es pública; escritura y borrado requieren el usuario IAM limitado creado por `provision-s3.ps1`. Los backups usan otro bucket privado. Las facturas usan un tercer bucket privado, cifrado y versionado: el navegador nunca recibe una URL pública de S3 y la descarga pasa por autorización del API.

Resend entrega emails de acceso, ciclo de reserva y recordatorios. Cada entrega incluye una clave de idempotencia. Los emails de reserva pueden adjuntar un calendario ICS.

## Scheduler, worker y escalado

`APP_ROLE` controla el proceso:

- `all`: API y scheduler juntos; modo económico inicial.
- `api`: solo servidor HTTP; permite varias réplicas.
- `worker`: application context sin puerto HTTP; ejecuta scheduler.

Los schedulers de recordatorios y monetización usan PostgreSQL advisory locks. Si dos procesos despiertan simultáneamente, uno trabaja y el otro termina ese tick. Además:

- Una restricción única impide crear dos recordatorios equivalentes.
- El reclamo `PENDING/FAILED → PROCESSING` es un update condicional atómico.
- Un job recupera leases `PROCESSING` abandonados.
- Resend evita duplicar una entrega con `Idempotency-Key`.
- Billing deduplica alertas de trial, consumo, facturas, pagos y vencimientos mediante un outbox persistente.
- La alerta de consumo solo se emite cuando el uso alcanza el 80% o el 100% del límite contratado. En modalidad Individual el modelo ya fija un administrador, un profesional y una sucursal, así que esos cupos no generan aviso mientras el plan no los amplíe; el correo reaparece cuando el negocio escala su plan y alcanza el nuevo límite.
- Los upgrades/downgrades pueden aplicarse inmediatamente o quedar programados para el cierre del periodo.
- Las renovaciones generan documentos internos y se confirman mediante pagos manuales; no existe cobro automático.
- Un upgrade administrativo es una transacción única: crea factura e ítems, consume el cupón, registra el pago y solo activa el plan cuando el total queda cubierto.
- Una factura acepta varios abonos. Cada pago conserva monto, fecha efectiva, método, referencia, nota y actor; el saldo se calcula desde el ledger.
- Los cupones soportan porcentaje o monto fijo, vigencia, activación y máximo de usos. La factura conserva el descuento histórico aunque la promoción cambie.
- Al completar el pago se genera un PDF interno Wegox/Bukky. Se almacena de forma privada con SHA-256; la descarga pasa por autorización del API.

En Lightsail la API usa `APP_ROLE=api` y un contenedor worker comparte la misma instancia, por lo que no implica pagar otra máquina. En ECS se despliegan dos servicios desde la misma imagen: API autoescalable y worker con una o más tareas protegidas por locks.

## Observabilidad

- Health check HTTP del backend y del frontend.
- Logs JSON rotados por Docker.
- Interceptor de latencia para requests lentos o fallidos.
- Estado del scheduler y resultados de batches en logs.
- Pruebas k6, Playwright, Lighthouse y SQL en `performance`.

## Calidad y cambios

El comando canónico es `pnpm run ci`: formato, lint, tipos, unit tests y builds. El workflow de producción añade PostgreSQL, migraciones, pruebas de integración y e2e antes de publicar imágenes.

Un cambio de datos debe incluir migración reversible. Un cambio de API debe actualizar sus DTOs, pruebas y consumidor frontend. Un cambio de variable pública del frontend debe desplegar una imagen nueva.

La suite se divide en tres niveles: Jest prueba dominio, seguridad, jobs y adaptadores del backend; Vitest prueba utilidades y contrato HTTP del navegador; Playwright recorre login, módulos operativos, reserva pública, facturación del negocio y administración comercial en desktop y móvil. Los E2E con credenciales se omiten explícitamente si el entorno no está preparado, evitando mutaciones accidentales sobre producción.

## Límites actuales

- No hay pagos integrados.
- Los documentos de cobro son internos y no fiscales.
- No hay WhatsApp/SMS nativo.
- No hay sincronización con calendarios externos.
- `requires_confirmation` todavía no constituye un flujo completo diferente.
- La producción económica es Single-AZ y comparte aplicación y base de datos; sus RTO/RPO dependen de snapshots y backups.

## Alta guiada del negocio

Los nuevos tenants requieren completar /setup antes de operar. La migración GuidedBusinessSetup1777900000000 conserva los tenants existentes con setup_required=false; los nuevos usan true. setup_completed_at y setup_data pertenecen al tenant, separados de la activación personal de User.

La invitación activa credenciales y sesión. El asistente guarda sucursal/apertura, profesional (automático en SOLO_PROVIDER), servicio, agenda y revisión. BusinessSetupService serializa los cambios con el bloqueo operativo existente, controla cobertura y capacidad, conserva IDs y audita. La finalización usa el motor real de disponibilidad y comprueba cuota de reservas; no crea reservas de demostración. Las rutas /business-setup requieren TENANT_ADMIN autenticado y derivan el tenant de la sesión.

DashboardShell dirige los tenants pendientes a /setup. TenantAccessInterceptor bloquea modificaciones operativas pendientes, manteniendo seguridad y facturación. BookingsService cierra el flujo público y la ficha administrativa no marca el negocio como listo hasta completar el alta. Un administrador adicional de un negocio ya configurado no repite los pasos. Cambiar la sucursal durante el alta exige reconfirmar disponibilidad.

Pruebas: test/business-setup.e2e-spec.ts (HTTP/PostgreSQL aislado) y e2e/guided-setup.spec.ts (escritorio/móvil). Las invitaciones deterministas de guided-setup.fixture.ts se generan exclusivamente en la base E2E protegida por E2E_DATABASE_CONFIRMATION. La búsqueda de dirección se simula en navegador; el resto del recorrido usa la API y la base reales.

### Alta: ubicación y apertura independientes

PUT /business-setup/address guarda coordenadas y zona sin inventar apertura. PUT /business-setup/opening guarda horario semanal validado; el endpoint location conserva compatibilidad. Recuperar una ubicación con business_hours vacío lleva al paso de apertura. No requiere otra migración.

is_active es habilitación administrativa; setup_required/setup_completed_at determinan alta pendiente. Las pantallas muestran ambas dimensiones sin presentar un alta incompleta como negocio operativo. El estado personal access_state se conserva para el reenvío de invitaciones, complementado con el estado del tenant. Resolver invitación devuelve operating_model y setup_pending para construir la secuencia completa desde la contraseña. Las acciones de compartir reservas requieren public_booking.enabled.

SetupVisual contiene progreso accesible e ilustraciones SVG; setup.module.css respeta reduced-motion. Los horarios ofrecen presets y edición manual opcional; setup-hours.ts valida las reglas en interfaz además de su validación de servidor.

## Cobros de servicios

Los métodos de pago, opciones, precios por moneda y conservación de condiciones en citas se documentan en [Métodos de pago](METODOS_DE_PAGO.md). La migración 52 incorpora la persistencia; la suscripción Bukky sigue siendo un dominio separado.

## Presentación de alta y negocios

El layout compartido de activación y setup, el Mesh Gradient persistente, sus alternativas accesibles y la composición adaptable de Negocios se describen en [Onboarding visual](ONBOARDING_VISUAL.md). Las validaciones y la persistencia del alta siguen en los componentes y endpoints existentes.
