import { normalizeCurrency } from '../common/money/money.util';
import { PaymentMethod } from '../payment-methods/payment-method.entity';
import { normalizePricing, paymentChoices } from '../payment-methods/payment-rules';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Tenant } from './entities/tenant.entity';
import { Location } from '../locations/entities/location.entity';
import { Employee } from '../employees/entities/employee.entity';
import { User } from '../users/entities/user.entity';
import { Service } from '../services/entity/service.entity';
import { EmployeeScheduleRule } from '../bookings/entities/employee-schedule-rule.entity';
import { BillingService } from '../billing/billing.service';
import { BookingsService } from '../bookings/bookings.service';
import { AuditService } from '../audit/audit.service';
import { lockTenantOperations } from '../common/operational-rules';
import { validateLocationHours } from '../locations/location-hours';
import { formatDateInTimeZone } from '../bookings/bookings.time-utils';
import {
  SetupAddressDto,
  SetupLocationDto,
  SetupProfessionalDto,
  SetupScheduleDto,
  SetupServiceDto,
} from './setup.dto';
type Actor = { sub: string; role: 'TENANT_ADMIN' | 'SUPER_ADMIN'; tenant_id: string | null };

@Injectable()
export class BusinessSetupService {
  constructor(
    private readonly db: DataSource,
    private readonly billing: BillingService,
    private readonly bookings: BookingsService,
    private readonly audit: AuditService,
  ) {}
  private id(actor: Actor) {
    if (actor.role !== 'TENANT_ADMIN' || !actor.tenant_id)
      throw new ForbiddenException('Entra con la cuenta del negocio.');
    return actor.tenant_id;
  }
  async status(actor: Actor) {
    const tenant = await this.db.getRepository(Tenant).findOneByOrFail({ id: this.id(actor) });
    const state = tenant.setup_data ?? {};
    const [location, employee, service, schedule, access] = await Promise.all([
      state.location_id
        ? this.db.getRepository(Location).findOneBy({ id: state.location_id, tenant_id: tenant.id })
        : null,
      state.employee_id
        ? this.db.getRepository(Employee).findOneBy({ id: state.employee_id, tenant_id: tenant.id })
        : null,
      state.service_id
        ? this.db.getRepository(Service).findOneBy({ id: state.service_id, tenant_id: tenant.id })
        : null,
      state.employee_id && state.location_id
        ? this.db.getRepository(EmployeeScheduleRule).findBy({
            tenant_id: tenant.id,
            employee_id: state.employee_id,
            location_id: state.location_id,
          })
        : [],
      this.billing.getAccessPolicy(tenant.id),
    ]);
    return {
      required: Boolean(tenant.setup_required && !tenant.setup_completed_at),
      model: tenant.operating_model,
      slug: tenant.slug,
      name: tenant.name,
      location,
      employee,
      service,
      schedule,
      schedule_saved: state.schedule_saved ?? false,
      payment_methods_saved: state.payment_methods_saved ?? !!service,
      pricing_saved: state.pricing_saved ?? !!service,
      revision: state.revision ?? 0,
      can_configure: access.can_configure,
    };
  }
  private async mutate(
    actor: Actor,
    action: string,
    run: (m: EntityManager, t: Tenant) => Promise<void>,
  ) {
    const id = this.id(actor);
    await this.db.transaction(async (m) => {
      await lockTenantOperations(m, id);
      const tenant = await m.getRepository(Tenant).findOneByOrFail({ id });
      if (action === 'BUSINESS_SETUP_COMPLETED' && tenant.setup_completed_at) return;
      if (!tenant.setup_required || tenant.setup_completed_at)
        throw new ConflictException('La configuración inicial ya está terminada.');
      if (!tenant.is_active || !(await this.billing.getEntitlements(id)).available)
        throw new ForbiddenException(
          'Regulariza el plan para continuar la configuración. Tu progreso está guardado.',
        );
      tenant.setup_data ??= {};
      await run(m, tenant);
      tenant.setup_data.revision = (tenant.setup_data.revision ?? 0) + 1;
      await m.save(tenant);
      await this.audit.log(
        {
          tenant_id: id,
          actor_user_id: actor.sub,
          action,
          entity: 'tenant',
          entity_id: id,
          message: 'Configuración guiada actualizada.',
        },
        m,
      );
    });
    return this.status(actor);
  }
  private async capacity(
    m: EntityManager,
    tenantId: string,
    metric: 'locations' | 'active_employees' | 'active_services',
  ) {
    const limits = (await this.billing.getEntitlements(tenantId)).limits;
    const entity =
      metric === 'locations' ? Location : metric === 'active_employees' ? Employee : Service;
    const count = await m.getRepository(entity).countBy({ tenant_id: tenantId, is_active: true });
    if (count >= Number(limits?.[metric] ?? 0))
      throw new ConflictException('El plan no tiene cupo para este recurso. Revisa Facturación.');
  }
  address(actor: Actor, dto: SetupAddressDto) {
    return this.location(actor, { ...dto, business_hours: [] }, true);
  }
  opening(actor: Actor, dto: SetupScheduleDto) {
    return this.mutate(actor, 'SETUP_OPENING_SAVED', async (m, t) => {
      const state = t.setup_data!;
      if (!state.location_id)
        throw new ConflictException('Guarda primero la ubicación de la sucursal.');
      const location = await m
        .getRepository(Location)
        .findOneByOrFail({ id: state.location_id, tenant_id: t.id });
      validateLocationHours(location.timezone, dto.business_hours);
      if (!dto.business_hours.some((d) => d.is_open && d.intervals.length))
        throw new BadRequestException('Selecciona al menos un día y una franja de apertura.');
      location.business_hours = dto.business_hours;
      await m.save(location);
      state.schedule_saved = false;
    });
  }
  location(actor: Actor, dto: SetupLocationDto, addressOnly = false) {
    if (!dto.name.trim() || !dto.address_line.trim())
      throw new BadRequestException('Indica el nombre y la dirección de la sucursal.');
    validateLocationHours(dto.timezone, dto.business_hours);
    if (!addressOnly && !dto.business_hours.some((d) => d.is_open && d.intervals.length))
      throw new BadRequestException('Abre al menos una franja de atención.');
    return this.mutate(actor, 'SETUP_LOCATION_SAVED', async (m, t) => {
      const state = t.setup_data!;
      const previous = state.location_id
        ? await m
            .getRepository(Location)
            .findOneByOrFail({ id: state.location_id, tenant_id: t.id })
        : null;
      if (!previous?.is_active) await this.capacity(m, t.id, 'locations');
      const location = await m.getRepository(Location).save(
        m.create(Location, {
          ...previous,
          name: dto.name.trim(),
          address_line: dto.address_line.trim(),
          city: dto.city?.trim() || previous?.city || null,
          state: dto.state?.trim() || previous?.state || null,
          country: dto.country?.trim() || previous?.country || null,
          postal_code: dto.postal_code?.trim() || previous?.postal_code || null,
          latitude: dto.latitude.toFixed(7),
          longitude: dto.longitude.toFixed(7),
          timezone: dto.timezone,
          business_hours: addressOnly ? (previous?.business_hours ?? []) : dto.business_hours,
          tenant_id: t.id,
          slug: previous?.slug ?? `inicio-${t.id.slice(0, 8)}`,
          is_active: true,
          is_public: true,
          is_primary:
            previous?.is_primary ??
            !(await m.getRepository(Location).existsBy({ tenant_id: t.id, is_primary: true })),
        }),
      );
      state.location_id = location.id;
      state.schedule_saved = false;
      if (t.operating_model === 'SOLO_PROVIDER') {
        const owner = await m.getRepository(Employee).findOneByOrFail({
          tenant_id: t.id,
          owner_user_id: t.primary_owner_user_id!,
          is_active: true,
        });
        const ownerUser = await m.getRepository(User).findOneByOrFail({
          id: t.primary_owner_user_id!,
          tenant_id: t.id,
        });
        owner.name = ownerUser.name;
        owner.schedule_timezone = location.timezone;
        await m.save(owner);
        state.employee_id = owner.id;
      }
      if (state.employee_id) await this.assign(m, state.employee_id, location.id);
    });
  }
  private async assign(m: EntityManager, employeeId: string, locationId: string) {
    await m.query(
      'INSERT INTO employee_locations(employee_id,location_id,is_primary,is_active) VALUES ($1,$2,true,true) ON CONFLICT (employee_id,location_id) DO UPDATE SET is_active=true',
      [employeeId, locationId],
    );
  }
  professional(actor: Actor, dto: SetupProfessionalDto) {
    if (!dto.myself && !dto.name.trim())
      throw new BadRequestException('Indica el nombre del profesional.');
    return this.mutate(actor, 'SETUP_PROFESSIONAL_SAVED', async (m, t) => {
      const s = t.setup_data!;
      if (!s.location_id) throw new ConflictException('Configura primero la sucursal.');
      if (t.operating_model === 'SOLO_PROVIDER')
        throw new ConflictException('Tu perfil individual ya está asignado.');
      const user = await m
        .getRepository(User)
        .findOneByOrFail({ id: actor.sub, tenant_id: t.id, is_active: true });
      const previous = s.employee_id
        ? await m.getRepository(Employee).findOneByOrFail({ id: s.employee_id, tenant_id: t.id })
        : dto.myself
          ? await m.getRepository(Employee).findOneBy({ tenant_id: t.id, owner_user_id: user.id })
          : null;
      if (previous?.owner_user_id && (!dto.myself || previous.owner_user_id !== user.id))
        throw new ConflictException('Este perfil ya está vinculado. Conserva su identidad.');
      if (!previous?.is_active) await this.capacity(m, t.id, 'active_employees');
      const email = (dto.myself ? user.email : dto.email).trim().toLowerCase();
      const duplicate = await m.getRepository(Employee).findOneBy({ tenant_id: t.id, email });
      if (duplicate && duplicate.id !== previous?.id)
        throw new ConflictException('Ya existe un profesional con ese correo.');
      const location = await m
        .getRepository(Location)
        .findOneByOrFail({ id: s.location_id, tenant_id: t.id });
      const employee = await m.getRepository(Employee).save(
        m.create(Employee, {
          ...previous,
          tenant_id: t.id,
          name: (dto.myself ? user.name : dto.name).trim(),
          email,
          owner_user_id: dto.myself ? user.id : null,
          is_active: true,
          schedule_timezone: location.timezone,
          slot_interval_minutes: 15,
        }),
      );
      s.employee_id = employee.id;
      await this.assign(m, employee.id, location.id);
    });
  }
  service(actor: Actor, dto: SetupServiceDto) {
    if (!dto.name.trim()) throw new BadRequestException('Indica el nombre del servicio.');
    return this.mutate(actor, 'SETUP_SERVICE_SAVED', async (m, t) => {
      const s = t.setup_data!;
      if (!s.location_id || !s.employee_id)
        throw new ConflictException('Completa la sucursal y el profesional.');
      const employee = await m
        .getRepository(Employee)
        .findOneByOrFail({ id: s.employee_id, tenant_id: t.id, is_active: true });
      const previous = s.service_id
        ? await m.getRepository(Service).findOneByOrFail({ id: s.service_id, tenant_id: t.id })
        : null;
      if (!previous?.is_active) await this.capacity(m, t.id, 'active_services');
      normalizeCurrency(dto.currency);
      const duplicate = await m
        .getRepository(Service)
        .findOneBy({ tenant_id: t.id, name: dto.name.trim() });
      if (duplicate && duplicate.id !== previous?.id)
        throw new ConflictException('Ya existe un servicio con ese nombre.');
      const service = await m.getRepository(Service).save(
        m.create(Service, {
          ...previous,
          tenant_id: t.id,
          name: dto.name.trim(),
          duration_minutes: dto.duration_minutes,
          price: dto.details_only && previous ? previous.price : dto.price.toFixed(2),
          currency: dto.details_only && previous ? previous.currency : dto.currency.toUpperCase(),
          ...(!dto.details_only &&
          (dto.payment_prices !== undefined || dto.payment_rates !== undefined)
            ? normalizePricing(
                dto.payment_prices,
                dto.payment_rates,
                await m.find(PaymentMethod, { where: { tenant_id: t.id } }),
              )
            : {}),
          requires_confirmation: dto.requires_confirmation ?? false,
          is_active: true,
          employees: [employee],
          capacity: 1,
          min_capacity: 1,
          max_capacity: 1,
          min_party_size: 1,
          max_party_size: 1,
          slot_capacity: 1,
          pricing_model: 'FLAT',
          booking_window_days: 60,
          min_notice_minutes: 0,
        }),
      );
      s.service_id = service.id;
      if (!dto.details_only) {
        s.pricing_saved = true;
        s.payment_methods_saved = true;
      } else if (!previous) {
        s.pricing_saved = false;
        s.payment_methods_saved = false;
      }
      await m.query(
        'INSERT INTO service_locations(service_id,location_id,is_active) VALUES($1,$2,true) ON CONFLICT (service_id,location_id) DO UPDATE SET is_active=true',
        [service.id, s.location_id],
      );
    });
  }
  paymentMethods(actor: Actor) {
    return this.mutate(actor, 'SETUP_PAYMENT_METHODS_SAVED', async (m, t) => {
      const methods = await m.find(PaymentMethod, { where: { tenant_id: t.id, is_active: true } });
      if (
        !methods.some(
          (method) =>
            method.currencies.length &&
            (!method.has_options || method.options.some((option) => option.is_active)),
        )
      )
        throw new BadRequestException(
          'Habilita al menos un método de pago con monedas y opciones disponibles.',
        );
      if (!t.setup_data!.service_id) throw new ConflictException('Completa primero tu servicio.');
      t.setup_data!.payment_methods_saved = true;
    });
  }
  schedule(actor: Actor, dto: SetupScheduleDto) {
    return this.mutate(actor, 'SETUP_SCHEDULE_SAVED', async (m, t) => {
      const s = t.setup_data!;
      if (!s.location_id || !s.employee_id || !s.service_id)
        throw new ConflictException('Completa primero el servicio y el profesional.');
      const location = await m
        .getRepository(Location)
        .findOneByOrFail({ id: s.location_id, tenant_id: t.id });
      validateLocationHours(location.timezone, dto.business_hours);
      if (!dto.business_hours.some((d) => d.is_open && d.intervals.length))
        throw new BadRequestException('Indica al menos una franja de trabajo.');
      for (const day of dto.business_hours.filter((d) => d.is_open))
        for (const range of day.intervals) {
          const opening = location.business_hours.find(
            (d) => d.day_of_week === day.day_of_week && d.is_open,
          );
          if (!opening?.intervals.some((r) => r.start <= range.start && r.end >= range.end))
            throw new BadRequestException(
              'La agenda debe estar dentro de la apertura de la sucursal.',
            );
        }
      await m
        .getRepository(EmployeeScheduleRule)
        .delete({ tenant_id: t.id, employee_id: s.employee_id, location_id: s.location_id });
      for (const day of dto.business_hours.filter((d) => d.is_open))
        for (const range of day.intervals)
          await m.getRepository(EmployeeScheduleRule).save(
            m.create(EmployeeScheduleRule, {
              tenant_id: t.id,
              employee_id: s.employee_id,
              location_id: s.location_id,
              day_of_week: day.day_of_week,
              start_time_local: range.start,
              end_time_local: range.end,
              is_active: true,
            }),
          );
      s.schedule_saved = true;
    });
  }
  private async available(actor: Actor, tenant: Tenant) {
    const s = tenant.setup_data!;
    if (
      !s?.location_id ||
      !s.employee_id ||
      !s.service_id ||
      !s.schedule_saved ||
      s.pricing_saved === false ||
      s.payment_methods_saved === false
    )
      throw new ConflictException('Completa todos los pasos antes de publicar.');
    const location = await this.db.getRepository(Location).findOneByOrFail({
      id: s.location_id,
      tenant_id: tenant.id,
      is_active: true,
      is_public: true,
    });
    await this.billing.assertWithinLimit(tenant.id, 'monthly_bookings');
    const pricedService = await this.db
      .getRepository(Service)
      .findOneByOrFail({ id: s.service_id, tenant_id: tenant.id });
    if (
      !paymentChoices(
        pricedService,
        await this.db.getRepository(PaymentMethod).findBy({ tenant_id: tenant.id }),
      ).length
    )
      throw new ConflictException(
        'Configura al menos una forma de pago para publicar el servicio.',
      );
    for (let offset = 0; offset < 60; offset++) {
      const date = formatDateInTimeZone(
        new Date(Date.now() + offset * 86400000),
        location.timezone,
      );
      const availability = await this.bookings.getAvailability(
        {
          location_id: location.id,
          employee_id: s.employee_id,
          service_ids: [s.service_id],
          date,
          party_size: 1,
        },
        actor,
      );
      if (availability.slots.length)
        return { date, timezone: location.timezone, slots: availability.slots.slice(0, 6) };
    }
    throw new ConflictException(
      'No hay horarios reservables en los próximos 60 días. Revisa duración, apertura y agenda.',
    );
  }
  async preview(actor: Actor) {
    const t = await this.db.getRepository(Tenant).findOneByOrFail({ id: this.id(actor) });
    if (!t.is_active || !(await this.billing.getEntitlements(t.id)).available)
      throw new ForbiddenException('Regulariza el plan para comprobar las reservas.');
    return this.available(actor, t);
  }
  finish(actor: Actor) {
    return this.mutate(actor, 'BUSINESS_SETUP_COMPLETED', async (_m, t) => {
      await this.available(actor, t);
      t.setup_completed_at = new Date();
    });
  }
}
