import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Tenant } from './entities/tenant.entity';
import { Employee } from '../employees/entities/employee.entity';
import { User } from '../users/entities/user.entity';
import { BillingService } from '../billing/billing.service';
import { AuditService } from '../audit/audit.service';
import { lockTenantOperations } from '../common/operational-rules';
import { ChangeOperatingModelDto } from './dto/change-operating-model.dto';
type CurrentJwtUser = {
  sub: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN';
  tenant_id: string | null;
};

@Injectable()
export class OperatingModelService {
  constructor(
    private readonly db: DataSource,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
  ) {}

  async options(id: string, actor: CurrentJwtUser) {
    this.assertTenant(id, actor);
    const tenant = await this.db.getRepository(Tenant).findOneBy({ id });
    if (!tenant) throw new NotFoundException('Negocio no encontrado.');
    const [administrators, employees] = await Promise.all([
      this.db.getRepository(User).find({
        where: { tenant_id: id, role: 'TENANT_ADMIN', is_active: true },
        select: { id: true, name: true, email: true },
        order: { name: 'ASC' },
      }),
      this.db.getRepository(Employee).find({
        where: { tenant_id: id },
        select: { id: true, name: true, is_active: true, owner_user_id: true },
        order: { name: 'ASC' },
      }),
    ]);
    return {
      tenant,
      administrators,
      employees,
      can_manage:
        actor.role === 'SUPER_ADMIN' ||
        !tenant.primary_owner_user_id ||
        tenant.primary_owner_user_id === actor.sub,
    };
  }

  async change(id: string, dto: ChangeOperatingModelDto, actor: CurrentJwtUser) {
    this.assertTenant(id, actor);
    return this.db.transaction(async (manager) => {
      await lockTenantOperations(manager, id);
      const tenant = await manager.getRepository(Tenant).findOneBy({ id });
      if (!tenant) throw new NotFoundException('Negocio no encontrado.');
      if (!tenant.is_active || !(await this.billing.getEntitlements(id)).available)
        throw new ForbiddenException(
          'Activa el negocio y regulariza su plan antes de cambiar la modalidad.',
        );
      if (
        actor.role !== 'SUPER_ADMIN' &&
        tenant.primary_owner_user_id &&
        tenant.primary_owner_user_id !== actor.sub
      )
        throw new ForbiddenException(
          'Solo el propietario o la administración de Bukky puede cambiar la modalidad.',
        );
      const ownerId = dto.primary_owner_user_id ?? tenant.primary_owner_user_id;
      if (actor.role !== 'SUPER_ADMIN' && ownerId !== actor.sub)
        throw new ForbiddenException(
          'La sustitución del propietario requiere la administración de Bukky.',
        );
      if (dto.operating_model === 'SOLO_PROVIDER' && (!ownerId || !dto.employee_id))
        throw new BadRequestException('Selecciona el propietario y su perfil profesional.');
      if (ownerId) {
        const owner = await manager
          .getRepository(User)
          .findOneBy({ id: ownerId, tenant_id: id, role: 'TENANT_ADMIN', is_active: true });
        if (!owner)
          throw new BadRequestException(
            'El propietario debe ser un administrador activo de este negocio.',
          );
      }
      const previous = {
        operating_model: tenant.operating_model,
        primary_owner_user_id: tenant.primary_owner_user_id,
      };
      if (dto.employee_id) {
        const employee = await manager
          .getRepository(Employee)
          .findOneBy({ id: dto.employee_id, tenant_id: id, is_active: true });
        if (!employee || !ownerId)
          throw new BadRequestException(
            'Selecciona un profesional activo y un propietario del negocio.',
          );
        if (
          employee.owner_user_id &&
          employee.owner_user_id !== ownerId &&
          employee.owner_user_id !== tenant.primary_owner_user_id
        )
          throw new ConflictException('El profesional ya está vinculado a otro administrador.');
        const linked = await manager
          .getRepository(Employee)
          .findOneBy({ tenant_id: id, owner_user_id: ownerId });
        if (linked && linked.id !== employee.id)
          throw new ConflictException(
            'El propietario ya tiene otro perfil profesional. Conserva ese perfil para mantener su historial.',
          );
        if (dto.operating_model === 'SOLO_PROVIDER') {
          const [dependencies] = await manager.query<Array<{ incompatible: boolean }>>(
            `SELECT EXISTS (SELECT 1 FROM employees WHERE tenant_id=$1 AND is_active AND id<>$2)
              OR EXISTS (SELECT 1 FROM bookings WHERE tenant_id=$1 AND employee_id<>$2 AND status IN ('PENDING','CONFIRMED') AND end_at_utc>now()) AS incompatible`,
            [id, employee.id],
          );
          if (dependencies?.incompatible)
            throw new ConflictException(
              'Gestiona las citas futuras y desactiva los otros profesionales antes de cambiar a individual.',
            );
        }
        employee.owner_user_id = ownerId;
        await manager.getRepository(Employee).save(employee);
      }
      tenant.operating_model = dto.operating_model;
      tenant.primary_owner_user_id = ownerId;
      await manager.getRepository(Tenant).save(tenant);
      await this.audit.log(
        {
          actor_user_id: actor.sub,
          tenant_id: id,
          action: 'OPERATING_MODEL_CHANGED',
          entity: 'tenant',
          entity_id: id,
          message: 'Modalidad y propietario actualizados.',
          metadata: {
            previous,
            operating_model: dto.operating_model,
            owner_user_id: ownerId,
            employee_id: dto.employee_id ?? null,
            reason: dto.reason.trim(),
          },
        },
        manager,
      );
      return tenant;
    });
  }

  private assertTenant(id: string, actor: CurrentJwtUser) {
    if (actor.role !== 'SUPER_ADMIN' && actor.tenant_id !== id)
      throw new ForbiddenException('No tienes acceso a este negocio.');
  }
}
