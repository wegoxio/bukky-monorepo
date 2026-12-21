import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export async function assertEmployeeActivationAllowed(
  manager: EntityManager,
  tenantId: string,
  employeeId?: string,
) {
  const [row] = await manager.query<Array<{ blocked: boolean }>>(
    `SELECT operating_model='SOLO_PROVIDER' AND EXISTS (SELECT 1 FROM employees e WHERE e.tenant_id=t.id AND e.is_active AND ($2::uuid IS NULL OR e.id<>$2::uuid)) AS blocked FROM tenants t WHERE id=$1::uuid`,
    [tenantId, employeeId ?? null],
  );
  if (row?.blocked)
    throw new ConflictException('Convierte el negocio a equipo antes de activar otro profesional.');
}

export async function assertOwnerCanBeDisabled(
  manager: EntityManager,
  tenantId: string,
  userId: string,
) {
  const [row] = await manager.query<Array<{ blocked: boolean }>>(
    'SELECT primary_owner_user_id=$2::uuid AS blocked FROM tenants WHERE id=$1::uuid',
    [tenantId, userId],
  );
  if (row?.blocked)
    throw new ConflictException(
      'Asigna otro propietario desde la modalidad del negocio antes de desactivar esta cuenta.',
    );
}

/** Shared lock order for operations that change a tenant's capacity or resources. */
export async function lockTenantOperations(manager: EntityManager, tenantId: string) {
  await manager.query('SELECT id FROM billing_accounts WHERE tenant_id=$1::uuid FOR UPDATE', [
    tenantId,
  ]);
}

export async function assertNoFutureBookings(
  manager: EntityManager,
  tenantId: string,
  resource: { employeeId?: string; serviceId?: string; locationId?: string },
) {
  const [row] = await manager.query<Array<{ exists: boolean }>>(
    `SELECT EXISTS (SELECT 1 FROM bookings b WHERE b.tenant_id=$1::uuid
      AND b.status IN ('PENDING','CONFIRMED') AND b.end_at_utc>now()
      AND ($2::uuid IS NULL OR b.employee_id=$2::uuid)
      AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM booking_items i WHERE i.booking_id=b.id AND i.service_id=$3::uuid))
      AND ($4::uuid IS NULL OR b.location_id=$4::uuid)) AS exists`,
    [
      tenantId,
      resource.employeeId ?? null,
      resource.serviceId ?? null,
      resource.locationId ?? null,
    ],
  );
  if (row?.exists)
    throw new ConflictException(
      'Este recurso tiene citas pendientes o confirmadas. Gestiona esas citas antes de desactivarlo.',
    );
}
