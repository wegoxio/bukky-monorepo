import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { UpsertLocationDto } from './dto/upsert-location.dto';
import { UpdateLocationAssignmentsDto } from './dto/update-location-assignments.dto';
import { Location } from './entities/location.entity';
import { validateLocationHours } from './location-hours';
import { lockTenantOperations, assertNoFutureBookings } from '../common/operational-rules';

type User = { sub: string; role: 'SUPER_ADMIN' | 'TENANT_ADMIN'; tenant_id: string | null };
type ServiceAssignmentRow = {
  id: string;
  name: string;
  is_active: boolean;
  image_url: string | null;
  icon_name: string | null;
};
type EmployeeAssignmentRow = {
  id: string;
  name: string;
  email: string | null;
  is_active: boolean;
  avatar_url: string | null;
};
type IdRow = { id: string };

@Injectable()
export class LocationsService {
  constructor(
    @InjectRepository(Location) private readonly repo: Repository<Location>,
    private readonly db: DataSource,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
  ) {}

  private tenant(user: User, requested?: string) {
    const value = user.role === 'SUPER_ADMIN' ? requested : user.tenant_id;
    if (!value) throw new ForbiddenException('El negocio es obligatorio.');
    return value;
  }

  list(user: User, tenantId?: string) {
    return this.repo.find({
      where: { tenant_id: this.tenant(user, tenantId) },
      order: { is_primary: 'DESC', name: 'ASC' },
    });
  }

  async find(id: string, user: User, tenantId?: string) {
    const row = await this.repo.findOneBy({ id, tenant_id: this.tenant(user, tenantId) });
    if (!row) throw new NotFoundException('Sucursal no encontrada.');
    return row;
  }

  async create(dto: UpsertLocationDto, user: User, tenantId?: string) {
    const tenant_id = this.tenant(user, tenantId);
    validateLocationHours(dto.timezone, dto.business_hours);
    return this.db.transaction(async (manager) => {
      await manager.query('SELECT id FROM billing_accounts WHERE tenant_id=$1::uuid FOR UPDATE', [
        tenant_id,
      ]);
      const entitlement = await this.billing.getEntitlements(tenant_id);
      if (!entitlement.available)
        throw new ForbiddenException(
          'El negocio necesita una suscripción vigente para configurar sucursales.',
        );
      const count = await manager.getRepository(Location).countBy({ tenant_id, is_active: true });
      if (dto.is_active !== false && count >= Number(entitlement.limits?.locations ?? 1))
        throw new BadRequestException('El plan actual no permite más sucursales activas.');
      const hasPrimary = await manager
        .getRepository(Location)
        .existsBy({ tenant_id, is_primary: true });
      if ((dto.is_primary || !hasPrimary) && dto.is_active === false)
        throw new BadRequestException('La sucursal principal debe estar activa.');
      if (dto.is_primary) await manager.update(Location, { tenant_id }, { is_primary: false });
      const row = manager.create(Location, {
        ...dto,
        tenant_id,
        slug: await this.uniqueSlug(manager.getRepository(Location), tenant_id, dto.name),
        latitude: dto.latitude.toFixed(7),
        longitude: dto.longitude.toFixed(7),
        status: dto.is_active === false ? 'INACTIVE' : 'ACTIVE',
        is_primary: hasPrimary ? (dto.is_primary ?? false) : true,
        is_active: dto.is_active ?? true,
        is_public: dto.is_public ?? true,
      });
      const saved = await manager.save(row);
      await manager.query(
        `INSERT INTO employee_locations(employee_id,location_id,is_primary,is_active,created_at)
        SELECT e.id,$1,$2,true,now() FROM employees e JOIN tenants t ON t.id=e.tenant_id
        WHERE t.id=$3 AND t.operating_model='SOLO_PROVIDER' AND e.owner_user_id=t.primary_owner_user_id AND e.is_active
        ON CONFLICT (employee_id,location_id) DO NOTHING`,
        [saved.id, saved.is_primary, tenant_id],
      );
      await this.audit.log(
        {
          actor_user_id: user.sub,
          tenant_id,
          action: 'LOCATION_CREATED',
          entity: 'location',
          entity_id: saved.id,
          message: `Sucursal "${saved.name}" creada.`,
          metadata: { location_id: saved.id },
        },
        manager,
      );
      return saved;
    });
  }

  async update(id: string, dto: UpsertLocationDto, user: User, tenantId?: string) {
    const tenant_id = this.tenant(user, tenantId);
    const row = await this.find(id, user, tenantId);
    if (row.is_primary && dto.is_active === false)
      throw new BadRequestException('Asigna otra sucursal principal antes de desactivarla.');
    if (row.is_primary && dto.is_primary === false)
      throw new BadRequestException(
        'Asigna otra sucursal principal antes de retirar esta selección.',
      );
    return this.db.transaction(async (manager) => {
      validateLocationHours(dto.timezone, dto.business_hours);
      await manager.query('SELECT id FROM billing_accounts WHERE tenant_id=$1::uuid FOR UPDATE', [
        tenant_id,
      ]);
      const fresh = await manager.getRepository(Location).findOneBy({ id, tenant_id });
      if (!fresh) throw new NotFoundException('Sucursal no encontrada.');
      Object.assign(row, fresh);
      if (row.is_primary && (dto.is_active === false || dto.is_primary === false))
        throw new BadRequestException(
          'Asigna otra sucursal principal antes de desactivarla o retirar esta selección.',
        );
      const entitlement = await this.billing.getEntitlements(tenant_id);
      if (dto.is_active === false)
        await assertNoFutureBookings(manager, tenant_id, { locationId: id });
      if (!entitlement.available)
        throw new ForbiddenException(
          'El negocio necesita una suscripción vigente para configurar sucursales.',
        );
      if (dto.is_active === true && !row.is_active) {
        const count = await manager.getRepository(Location).countBy({ tenant_id, is_active: true });
        if (count >= Number(entitlement.limits?.locations ?? 1))
          throw new BadRequestException('El plan actual no permite más sucursales activas.');
      }
      if (dto.is_primary && (dto.is_active ?? row.is_active) === false)
        throw new BadRequestException('La sucursal principal debe estar activa.');
      if (dto.is_primary) await manager.update(Location, { tenant_id }, { is_primary: false });
      Object.assign(row, dto, {
        latitude: dto.latitude.toFixed(7),
        longitude: dto.longitude.toFixed(7),
        status: (dto.is_active ?? row.is_active) ? 'ACTIVE' : 'INACTIVE',
      });
      const saved = await manager.save(row);
      await this.audit.log(
        {
          actor_user_id: user.sub,
          tenant_id,
          action: 'LOCATION_UPDATED',
          entity: 'location',
          entity_id: saved.id,
          message: `Sucursal "${saved.name}" actualizada.`,
          metadata: { location_id: saved.id },
        },
        manager,
      );
      return saved;
    });
  }

  async getAssignments(id: string, user: User, tenantId?: string) {
    const tenant_id = this.tenant(user, tenantId);
    await this.find(id, user, tenantId);
    const [services, employees, serviceRows, employeeRows] = await Promise.all([
      this.db.query<ServiceAssignmentRow[]>(
        'SELECT id, name, is_active, image_url, icon_name FROM services WHERE tenant_id = $1 ORDER BY name',
        [tenant_id],
      ),
      this.db.query<EmployeeAssignmentRow[]>(
        'SELECT id, name, email, is_active, avatar_url FROM employees WHERE tenant_id = $1 ORDER BY name',
        [tenant_id],
      ),
      this.db.query<Array<{ service_id: string }>>(
        'SELECT service_id FROM service_locations WHERE location_id = $1 AND is_active = true',
        [id],
      ),
      this.db.query<Array<{ employee_id: string }>>(
        'SELECT employee_id FROM employee_locations WHERE location_id = $1 AND is_active = true',
        [id],
      ),
    ]);
    return {
      services,
      employees,
      service_ids: serviceRows.map((row) => row.service_id),
      employee_ids: employeeRows.map((row) => row.employee_id),
    };
  }

  async updateAssignments(
    id: string,
    dto: UpdateLocationAssignmentsDto,
    user: User,
    tenantId?: string,
  ) {
    const tenant_id = this.tenant(user, tenantId);
    await this.find(id, user, tenantId);
    await this.db.transaction(async (manager) => {
      await lockTenantOperations(manager, tenant_id);
      const [broken] = await manager.query<Array<{ exists: boolean }>>(
        `SELECT EXISTS (SELECT 1 FROM bookings b WHERE b.tenant_id=$1::uuid AND b.location_id=$2::uuid
          AND b.status IN ('PENDING','CONFIRMED') AND b.end_at_utc>now()
          AND (NOT (b.employee_id=ANY($3::uuid[])) OR EXISTS (SELECT 1 FROM booking_items i WHERE i.booking_id=b.id AND NOT (i.service_id=ANY($4::uuid[]))))) AS exists`,
        [tenant_id, id, dto.employee_ids, dto.service_ids],
      );
      if (broken?.exists)
        throw new BadRequestException(
          'No puedes retirar asignaciones utilizadas por citas pendientes o confirmadas. Gestiona primero esas citas.',
        );
      const services = dto.service_ids.length
        ? await manager.query<IdRow[]>(
            'SELECT id FROM services WHERE tenant_id = $1 AND id = ANY($2::uuid[])',
            [tenant_id, dto.service_ids],
          )
        : [];
      const employees = dto.employee_ids.length
        ? await manager.query<IdRow[]>(
            'SELECT id FROM employees WHERE tenant_id = $1 AND id = ANY($2::uuid[])',
            [tenant_id, dto.employee_ids],
          )
        : [];
      if (
        services.length !== dto.service_ids.length ||
        employees.length !== dto.employee_ids.length
      )
        throw new BadRequestException('Hay asignaciones que no pertenecen al negocio.');
      await manager.query('DELETE FROM service_locations WHERE location_id = $1', [id]);
      await manager.query('DELETE FROM employee_locations WHERE location_id = $1', [id]);
      for (const serviceId of dto.service_ids)
        await manager.query(
          'INSERT INTO service_locations (service_id, location_id, is_active, created_at) VALUES ($1, $2, true, now())',
          [serviceId, id],
        );
      for (const employeeId of dto.employee_ids)
        await manager.query(
          'INSERT INTO employee_locations (employee_id, location_id, is_active, created_at) VALUES ($1, $2, true, now())',
          [employeeId, id],
        );
      await this.audit.log(
        {
          actor_user_id: user.sub,
          tenant_id,
          action: 'LOCATION_ASSIGNMENTS_UPDATED',
          entity: 'location',
          entity_id: id,
          message: 'Asignaciones de sucursal actualizadas.',
          metadata: {
            location_id: id,
            service_ids: dto.service_ids,
            employee_ids: dto.employee_ids,
          },
        },
        manager,
      );
    });
    return this.getAssignments(id, user, tenantId);
  }

  private async uniqueSlug(repo: Repository<Location>, tenantId: string, name: string) {
    const base =
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'sucursal';
    let slug = base;
    for (let n = 2; await repo.exist({ where: { tenant_id: tenantId, slug } }); n++)
      slug = `${base}-${n}`;
    return slug;
  }
}
