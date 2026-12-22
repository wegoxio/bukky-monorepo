import { PaymentMethod } from '../payment-methods/payment-method.entity';
import { paymentChoices, selectPayment } from '../payment-methods/payment-rules';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { AuditService } from '../audit/audit.service';
import { normalizePhoneInput } from '../common/phone/phone.util';
import { calculateLineTotal, normalizeMoney } from '../common/money/money.util';
import { Employee } from '../employees/entities/employee.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { Service } from '../services/entity/service.entity';
import { Tenant } from '../tenant/entities/tenant.entity';
import { Brackets, DataSource, In, LessThan, MoreThan, Repository } from 'typeorm';
import { Booking } from './entities/booking.entity';
import { BookingItem } from './entities/booking-item.entity';
import { EmployeeScheduleRule } from './entities/employee-schedule-rule.entity';
import { EmployeeScheduleBreak } from './entities/employee-schedule-break.entity';
import { EmployeeTimeOff } from './entities/employee-time-off.entity';
import { EligibleEmployeesQueryDto } from './dto/eligible-employees-query.dto';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { SetEmployeeScheduleDto } from './dto/set-employee-schedule.dto';
import { CreateEmployeeTimeOffDto } from './dto/create-employee-time-off.dto';
import {
  formatDateInTimeZone,
  generateSlots,
  getDayOfWeekFromDateString,
  getUtcRangeForLocalDate,
  hasOverlappingTimeRanges,
  parseTimeToMinutes,
  subtractIntervals,
  zonedDateTimeToUtc,
} from './bookings.time-utils';
import { CreateBookingDto } from './dto/create-booking.dto';
import {
  BOOKING_BLOCKING_STATUSES,
  BOOKING_CANCELLATION_STATUSES,
  BOOKING_STATUSES,
  BOOKING_STATUS_TRANSITIONS,
  type BookingSource,
  type BookingStatus,
} from './bookings.constants';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { RescheduleBookingDto } from './dto/reschedule-booking.dto';
import {
  PublicBookingConfirmation,
  PublicBookingEmployee,
  PublicBookingManagement,
  PublicBookingService,
} from './bookings-public.types';
import { CreateManualBookingDto } from './dto/create-manual-booking.dto';
import { ReschedulePublicBookingDto } from './dto/reschedule-public-booking.dto';
import { UpdatePublicBookingDetailsDto } from './dto/update-public-booking-details.dto';
import { CustomersService } from '../customers/customers.service';
import { BillingService } from '../billing/billing.service';
import { Location } from '../locations/entities/location.entity';
import { intersectOpeningHours } from '../locations/location-hours';
import { lockTenantOperations } from '../common/operational-rules';

type CurrentJwtUser = {
  sub: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN';
  tenant_id: string | null;
};

type BookingCreationDtoLike = {
  payment_method_id?: string;
  payment_option_id?: string;
  payment_currency?: string;
  expected_unit_price?: string;
  location_id?: string;
  employee_id: string;
  service_ids: string[];
  start_at_utc: string;
  party_size?: number;
  customer_name: string;
  customer_email?: string | null;
  customer_phone?: string | null;
  customer_phone_country_iso2?: string | null;
  customer_phone_national_number?: string | null;
  notes?: string | null;
};

type BookingCreationMode = 'SLOT' | 'MANUAL';

type CreateBookingOptions = {
  actorUserId: string | null;
  source: BookingSource;
  creationMode: BookingCreationMode;
  status?: BookingStatus;
  cancellationReason?: string | null;
  allowOverlap?: boolean;
  sendCreateNotifications?: boolean;
  waitForCreateNotifications?: boolean;
  idempotencyKey?: string | null;
};

type Interval = {
  start: Date;
  end: Date;
};

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingsRepository: Repository<Booking>,
    @InjectRepository(EmployeeScheduleRule)
    private readonly scheduleRulesRepository: Repository<EmployeeScheduleRule>,
    @InjectRepository(EmployeeScheduleBreak)
    private readonly scheduleBreaksRepository: Repository<EmployeeScheduleBreak>,
    @InjectRepository(EmployeeTimeOff)
    private readonly employeeTimeOffRepository: Repository<EmployeeTimeOff>,
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    @InjectRepository(Service)
    private readonly servicesRepository: Repository<Service>,
    @InjectRepository(Tenant)
    private readonly tenantsRepository: Repository<Tenant>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly customersService?: CustomersService,
    private readonly billingService?: BillingService,
  ) {}

  async findEligibleEmployees(
    query: EligibleEmployeesQueryDto,
    currentUser: CurrentJwtUser,
  ): Promise<Employee[]> {
    const tenantId = this.requireTenantId(currentUser);
    return this.findEligibleEmployeesByTenantId(tenantId, query.service_ids, query.location_id);
  }

  async listPublicServicesByTenantSlug(
    tenantSlug: string,
    locationId?: string,
  ): Promise<PublicBookingService[]> {
    const tenant = await this.findActiveTenantBySlug(tenantSlug);
    const resolvedLocationId =
      locationId ||
      (
        await this.dataSource.query<{ id: string }[]>(
          'SELECT id FROM locations WHERE tenant_id=$1 AND is_primary=true AND is_active=true LIMIT 1',
          [tenant.id],
        )
      )[0]?.id;
    if (!resolvedLocationId) return [];
    await this.requireOperationalLocation(tenant.id, resolvedLocationId, true);
    const services = await this.servicesRepository.find({
      where: {
        tenant_id: tenant.id,
        is_active: true,
      },
      relations: {
        employees: true,
      },
      order: {
        sort_order: 'ASC',
        created_at: 'DESC',
      },
    });

    const publicEmployeeWorkingDays = await this.buildPublicEmployeeWorkingDaysMap(
      tenant.id,
      services.flatMap((service) => service.employees.map((employee) => employee.id)),
      resolvedLocationId,
    );
    const [serviceAssignments, employeeAssignments] = await Promise.all([
      this.dataSource.query<{ service_id: string }[]>(
        'SELECT service_id FROM service_locations WHERE location_id=$1 AND is_active=true',
        [resolvedLocationId],
      ),
      this.dataSource.query<{ employee_id: string }[]>(
        'SELECT employee_id FROM employee_locations WHERE location_id=$1 AND is_active=true',
        [resolvedLocationId],
      ),
    ]);
    const methods = await this.dataSource
      .getRepository(PaymentMethod)
      .findBy({ tenant_id: tenant.id });
    const locationServiceIds = new Set(serviceAssignments.map((row) => row.service_id));
    const locationEmployeeIds = new Set(employeeAssignments.map((row) => row.employee_id));

    return services
      .filter((service) => locationServiceIds.has(service.id))
      .map((service) => {
        const eligibleEmployees = service.employees
          .filter(
            (employee) =>
              employee.is_active &&
              employee.tenant_id === tenant.id &&
              locationEmployeeIds.has(employee.id),
          )
          .map((employee) =>
            this.toPublicBookingEmployee(employee, publicEmployeeWorkingDays.get(employee.id)),
          );

        const payment_choices = paymentChoices(service, methods);
        if (eligibleEmployees.length === 0 || payment_choices.length === 0) {
          return null;
        }

        return {
          id: service.id,
          name: service.name,
          description: service.description,
          instructions: service.instructions,
          image_url: service.image_url ?? null,
          icon_name: service.icon_name ?? null,
          duration_minutes: service.duration_minutes,
          capacity: service.capacity,
          min_capacity: service.min_capacity,
          max_capacity: service.max_capacity,
          min_party_size: service.min_party_size,
          max_party_size: service.max_party_size,
          slot_capacity: service.slot_capacity,
          pricing_model: service.pricing_model,
          requires_confirmation: service.requires_confirmation,
          payment_choices,
          price: Number(service.price).toFixed(2),
          currency: service.currency,
          is_active: service.is_active,
          employees: eligibleEmployees,
        };
      })
      .filter((service): service is PublicBookingService => service !== null);
  }

  async listPublicLocationsByTenantSlug(tenantSlug: string) {
    const tenant = await this.findActiveTenantBySlug(tenantSlug);
    return this.dataSource.query<
      Array<{
        id: string;
        name: string;
        slug: string;
        address_line: string;
        city: string | null;
        state: string | null;
        country: string;
        postal_code: string | null;
        latitude: string;
        longitude: string;
        timezone: string;
        phone: string | null;
        whatsapp: string | null;
        email: string | null;
        arrival_instructions: string | null;
        business_hours: unknown[];
        is_primary: boolean;
      }>
    >(
      `SELECT id,name,slug,address_line,city,state,country,postal_code,latitude,longitude,timezone,phone,whatsapp,email,arrival_instructions,business_hours,is_primary
       FROM locations WHERE tenant_id=$1::uuid AND is_active=true AND is_public=true ORDER BY is_primary DESC,name ASC`,
      [tenant.id],
    );
  }

  async findPublicEligibleEmployeesByTenantSlug(
    tenantSlug: string,
    query: EligibleEmployeesQueryDto,
  ): Promise<PublicBookingEmployee[]> {
    const tenant = await this.findActiveTenantBySlug(tenantSlug);
    if (query.location_id)
      await this.requireOperationalLocation(tenant.id, query.location_id, true);
    const employees = await this.findEligibleEmployeesByTenantId(
      tenant.id,
      query.service_ids,
      query.location_id,
    );
    const publicEmployeeWorkingDays = await this.buildPublicEmployeeWorkingDaysMap(
      tenant.id,
      employees.map((employee) => employee.id),
      query.location_id,
    );

    return employees.map((employee) =>
      this.toPublicBookingEmployee(employee, publicEmployeeWorkingDays.get(employee.id)),
    );
  }

  async setEmployeeSchedule(
    employeeId: string,
    dto: SetEmployeeScheduleDto,
    currentUser: CurrentJwtUser,
  ): Promise<{
    employee_id: string;
    schedule_timezone: string;
    slot_interval_minutes: number;
    working_hours: EmployeeScheduleRule[];
    breaks: EmployeeScheduleBreak[];
  }> {
    const tenantId = this.requireTenantId(currentUser);
    const employee = await this.findTenantEmployee(employeeId, tenantId);
    const assignment = await this.dataSource.query<{ employee_id: string }[]>(
      `SELECT el.employee_id FROM employee_locations el
       JOIN locations l ON l.id = el.location_id
       WHERE el.employee_id = $1::uuid AND el.location_id = $2::uuid
         AND el.is_active = true AND l.tenant_id = $3::uuid AND l.is_active = true`,
      [employee.id, dto.location_id, tenantId],
    );
    if (assignment.length === 0) {
      throw new BadRequestException('El profesional no está asignado a esta sucursal.');
    }
    const existingWorkingHoursCount = await this.scheduleRulesRepository.count({
      where: {
        tenant_id: tenantId,
        employee_id: employee.id,
        location_id: dto.location_id,
        is_active: true,
      },
    });
    const scheduleAction =
      existingWorkingHoursCount > 0 ? 'EMPLOYEE_SCHEDULE_UPDATED' : 'EMPLOYEE_SCHEDULE_CREATED';

    const scheduleTimezone = dto.schedule_timezone?.trim() || employee.schedule_timezone || 'UTC';
    this.assertValidTimezone(scheduleTimezone);

    if (hasOverlappingTimeRanges(dto.working_hours)) {
      throw new BadRequestException('El horario laboral contiene intervalos superpuestos');
    }

    if (dto.breaks && hasOverlappingTimeRanges(dto.breaks)) {
      throw new BadRequestException('Los descansos contienen intervalos superpuestos');
    }

    if (dto.breaks && dto.breaks.length > 0) {
      this.ensureBreaksInsideWorkingHours(dto.working_hours, dto.breaks);
    }

    await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, tenantId);
      const schedulesAtOtherLocations = await manager.query<
        Array<{
          location_id: string;
          location_name: string;
          day_of_week: number;
          start_time_local: string;
          end_time_local: string;
        }>
      >(
        `SELECT r.location_id::text, l.name AS location_name, r.day_of_week,
              r.start_time_local::text, r.end_time_local::text
       FROM employee_schedule_rules r
       JOIN locations l ON l.id = r.location_id
       WHERE r.tenant_id = $1::uuid
         AND r.employee_id = $2::uuid
         AND r.location_id <> $3::uuid
         AND r.is_active = true
         AND l.is_active = true`,
        [tenantId, employee.id, dto.location_id],
      );
      for (const candidate of dto.working_hours) {
        const candidateStart = parseTimeToMinutes(candidate.start_time_local);
        const candidateEnd = parseTimeToMinutes(candidate.end_time_local);
        const conflict = schedulesAtOtherLocations.find(
          (existing) =>
            existing.day_of_week === candidate.day_of_week &&
            candidateStart < parseTimeToMinutes(existing.end_time_local) &&
            candidateEnd > parseTimeToMinutes(existing.start_time_local),
        );
        if (conflict) {
          throw new ConflictException(
            `El profesional ya tiene un horario superpuesto en la sucursal "${conflict.location_name}".`,
          );
        }
      }

      await manager.getRepository(Employee).update(
        { id: employee.id, tenant_id: tenantId },
        {
          schedule_timezone: scheduleTimezone,
        },
      );

      await manager.getRepository(EmployeeScheduleRule).delete({
        tenant_id: tenantId,
        employee_id: employee.id,
        location_id: dto.location_id,
      });
      await manager.getRepository(EmployeeScheduleBreak).delete({
        tenant_id: tenantId,
        employee_id: employee.id,
        location_id: dto.location_id,
      });

      const scheduleRules = dto.working_hours.map((interval) =>
        manager.getRepository(EmployeeScheduleRule).create({
          tenant_id: tenantId,
          employee_id: employee.id,
          location_id: dto.location_id,
          day_of_week: interval.day_of_week,
          start_time_local: this.normalizeLocalTime(interval.start_time_local),
          end_time_local: this.normalizeLocalTime(interval.end_time_local),
          is_active: true,
        }),
      );

      if (scheduleRules.length > 0) {
        await manager.getRepository(EmployeeScheduleRule).save(scheduleRules);
      }

      const scheduleBreaks = (dto.breaks ?? []).map((interval) =>
        manager.getRepository(EmployeeScheduleBreak).create({
          tenant_id: tenantId,
          employee_id: employee.id,
          location_id: dto.location_id,
          day_of_week: interval.day_of_week,
          start_time_local: this.normalizeLocalTime(interval.start_time_local),
          end_time_local: this.normalizeLocalTime(interval.end_time_local),
          is_active: true,
        }),
      );

      if (scheduleBreaks.length > 0) {
        await manager.getRepository(EmployeeScheduleBreak).save(scheduleBreaks);
      }
    });

    await this.auditService.log({
      actor_user_id: currentUser.sub,
      tenant_id: tenantId,
      action: scheduleAction,
      entity: 'employee',
      entity_id: employee.id,
      metadata: {
        schedule_timezone: scheduleTimezone,
        slot_interval_minutes: employee.slot_interval_minutes ?? 15,
        working_hours_count: dto.working_hours.length,
        breaks_count: dto.breaks?.length ?? 0,
        location_id: dto.location_id,
      },
    });

    return this.getEmployeeSchedule(employee.id, currentUser, dto.location_id);
  }

  async getEmployeeSchedule(
    employeeId: string,
    currentUser: CurrentJwtUser,
    locationId?: string,
  ): Promise<{
    employee_id: string;
    schedule_timezone: string;
    slot_interval_minutes: number;
    working_hours: EmployeeScheduleRule[];
    breaks: EmployeeScheduleBreak[];
    active_time_off: EmployeeTimeOff[];
  }> {
    const tenantId = this.requireTenantId(currentUser);
    const employee = await this.findTenantEmployee(employeeId, tenantId);

    const [workingHours, breaks, activeTimeOff] = await Promise.all([
      this.scheduleRulesRepository.find({
        where: {
          tenant_id: tenantId,
          employee_id: employee.id,
          ...(locationId ? { location_id: locationId } : {}),
          is_active: true,
        },
        order: {
          day_of_week: 'ASC',
          start_time_local: 'ASC',
        },
      }),
      this.scheduleBreaksRepository.find({
        where: {
          tenant_id: tenantId,
          employee_id: employee.id,
          ...(locationId ? { location_id: locationId } : {}),
          is_active: true,
        },
        order: {
          day_of_week: 'ASC',
          start_time_local: 'ASC',
        },
      }),
      this.employeeTimeOffRepository.find({
        where: {
          tenant_id: tenantId,
          employee_id: employee.id,
          is_active: true,
          end_at_utc: MoreThan(new Date()),
        },
        order: {
          start_at_utc: 'ASC',
        },
      }),
    ]);

    return {
      employee_id: employee.id,
      schedule_timezone: employee.schedule_timezone || 'UTC',
      slot_interval_minutes: employee.slot_interval_minutes ?? 15,
      working_hours: workingHours,
      breaks,
      active_time_off: activeTimeOff,
    };
  }

  async createEmployeeTimeOff(
    employeeId: string,
    dto: CreateEmployeeTimeOffDto,
    currentUser: CurrentJwtUser,
  ): Promise<EmployeeTimeOff> {
    const tenantId = this.requireTenantId(currentUser);
    const employee = await this.findTenantEmployee(employeeId, tenantId);

    const startAt = new Date(dto.start_at_utc);
    const endAt = new Date(dto.end_at_utc);

    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new BadRequestException('Rango de bloqueo inválido');
    }

    if (endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException('end_at_utc debe ser mayor que start_at_utc');
    }

    const created = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, tenantId);
      const lockedEmployee = await manager.getRepository(Employee).findOne({
        where: { id: employee.id, tenant_id: tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedEmployee) {
        throw new NotFoundException('No se encontrÃ³ el profesional');
      }

      const conflictingBooking = await manager.getRepository(Booking).findOne({
        where: {
          tenant_id: tenantId,
          employee_id: employee.id,
          status: In([...BOOKING_BLOCKING_STATUSES]),
          busy_start_at_utc: LessThan(endAt),
          busy_end_at_utc: MoreThan(startAt),
        },
      });
      if (conflictingBooking) {
        throw new ConflictException(
          'La ausencia se solapa con una cita activa. Cancela o reasigna la cita antes de bloquear el horario.',
        );
      }

      return manager.getRepository(EmployeeTimeOff).save(
        manager.getRepository(EmployeeTimeOff).create({
          tenant_id: tenantId,
          employee_id: employee.id,
          start_at_utc: startAt,
          end_at_utc: endAt,
          reason: dto.reason?.trim() ?? null,
          is_active: true,
        }),
      );
    });

    await this.auditService.log({
      actor_user_id: currentUser.sub,
      tenant_id: tenantId,
      action: 'EMPLOYEE_TIME_OFF_CREATED',
      entity: 'employee',
      entity_id: employee.id,
      metadata: {
        time_off_id: created.id,
        start_at_utc: created.start_at_utc.toISOString(),
        end_at_utc: created.end_at_utc.toISOString(),
      },
    });

    return created;
  }

  async removeEmployeeTimeOff(
    employeeId: string,
    timeOffId: string,
    currentUser: CurrentJwtUser,
  ): Promise<{ id: string }> {
    const tenantId = this.requireTenantId(currentUser);
    const employee = await this.findTenantEmployee(employeeId, tenantId);

    const timeOff = await this.employeeTimeOffRepository.findOne({
      where: {
        id: timeOffId,
        tenant_id: tenantId,
        employee_id: employee.id,
      },
    });

    if (!timeOff) {
      throw new NotFoundException('No se encontró el bloqueo del profesional');
    }

    await this.employeeTimeOffRepository.remove(timeOff);

    await this.auditService.log({
      actor_user_id: currentUser.sub,
      tenant_id: tenantId,
      action: 'EMPLOYEE_TIME_OFF_REMOVED',
      entity: 'employee',
      entity_id: employee.id,
      metadata: {
        time_off_id: timeOff.id,
      },
    });

    return { id: timeOff.id };
  }

  async getAvailability(
    query: AvailabilityQueryDto,
    currentUser: CurrentJwtUser,
  ): Promise<{
    employee_id: string;
    date: string;
    timezone: string;
    slot_interval_minutes: number;
    required_duration_minutes: number;
    service_ids: string[];
    slots: Array<{ start_at_utc: string; end_at_utc: string }>;
  }> {
    const tenantId = this.requireTenantId(currentUser);
    return this.getAvailabilityByTenantId(tenantId, query);
  }

  async getPublicAvailabilityByTenantSlug(
    tenantSlug: string,
    query: AvailabilityQueryDto,
  ): Promise<{
    employee_id: string;
    date: string;
    timezone: string;
    slot_interval_minutes: number;
    required_duration_minutes: number;
    service_ids: string[];
    slots: Array<{ start_at_utc: string; end_at_utc: string }>;
  }> {
    const tenant = await this.findActiveTenantBySlug(tenantSlug);
    await this.requireOperationalLocation(tenant.id, query.location_id, true);
    return this.getAvailabilityByTenantId(tenant.id, query);
  }

  async createPublicBookingByTenantSlug(
    tenantSlug: string,
    dto: CreateBookingDto,
    idempotencyKey: string,
  ): Promise<PublicBookingConfirmation> {
    const tenant = await this.findActiveTenantBySlug(tenantSlug);
    const existing = await this.bookingsRepository.findOne({
      where: { tenant_id: tenant.id, idempotency_key: idempotencyKey },
      relations: { employee: true, items: true },
    });
    if (existing) {
      return this.toPublicBookingConfirmation(existing);
    }
    const booking = await this.createBookingForTenant(tenant.id, dto, {
      actorUserId: null,
      source: 'WEB',
      creationMode: 'SLOT',
      sendCreateNotifications: true,
      waitForCreateNotifications: true,
      idempotencyKey,
    });
    return this.toPublicBookingConfirmation(booking);
  }

  async createBooking(
    dto: CreateBookingDto | CreateManualBookingDto,
    currentUser: CurrentJwtUser,
    creationMode: BookingCreationMode = 'SLOT',
  ): Promise<Booking> {
    const tenantId = this.requireTenantId(currentUser);

    if (creationMode === 'MANUAL') {
      const manualDto = dto as CreateManualBookingDto;
      return this.createBookingForTenant(tenantId, manualDto, {
        actorUserId: currentUser.sub,
        source: 'MANUAL',
        creationMode: 'MANUAL',
        status: manualDto.status,
        cancellationReason: manualDto.cancellation_reason?.trim() || null,
        allowOverlap: manualDto.allow_overlap ?? false,
        sendCreateNotifications: true,
      });
    }

    const strictDto = dto as CreateBookingDto;
    return this.createBookingForTenant(tenantId, strictDto, {
      actorUserId: currentUser.sub,
      source: strictDto.source ?? 'ADMIN',
      creationMode: 'SLOT',
      sendCreateNotifications: true,
    });
  }

  async createManualBooking(
    dto: CreateManualBookingDto,
    currentUser: CurrentJwtUser,
  ): Promise<Booking> {
    return this.createBooking(dto, currentUser, 'MANUAL');
  }

  async listBookings(
    query: ListBookingsQueryDto,
    currentUser: CurrentJwtUser,
  ): Promise<{
    data: Booking[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      total_pages: number;
    };
    summary: { today_count: number };
  }> {
    const tenantId =
      currentUser.role === 'SUPER_ADMIN'
        ? query.tenant_id?.trim() || null
        : this.requireTenantId(currentUser);
    const page = this.normalizePage(query.page);
    const limit = this.normalizeLimit(query.limit);
    const timezone = query.timezone?.trim() || 'UTC';
    const sort = query.sort ?? (query.date_from || query.date_to ? 'start_asc' : 'created_desc');
    this.assertValidTimezone(timezone);
    const todayRange = getUtcRangeForLocalDate(
      formatDateInTimeZone(new Date(), timezone),
      timezone,
    );
    const todayCountQuery = this.bookingsRepository
      .createQueryBuilder('today_booking')
      .where(
        'today_booking.start_at_utc >= :todayStart AND today_booking.start_at_utc < :todayEnd',
        { todayStart: todayRange.start, todayEnd: todayRange.end },
      );
    if (tenantId) todayCountQuery.andWhere('today_booking.tenant_id = :tenantId', { tenantId });
    const todayCount = await todayCountQuery.getCount();

    const baseQb = this.bookingsRepository.createQueryBuilder('booking').where('1 = 1');
    if (tenantId) baseQb.andWhere('booking.tenant_id = :tenantId', { tenantId });
    if (query.location_id)
      baseQb.andWhere('booking.location_id = :locationId', { locationId: query.location_id });

    if (query.employee_id) {
      baseQb.andWhere('booking.employee_id = :employeeId', {
        employeeId: query.employee_id,
      });
    }

    if (query.status) {
      baseQb.andWhere('booking.status = :status', {
        status: query.status,
      });
    }

    if (query.date) {
      const { start, end } = getUtcRangeForLocalDate(query.date, timezone);

      baseQb.andWhere('booking.start_at_utc >= :start AND booking.start_at_utc < :end', {
        start,
        end,
      });
    } else {
      if (query.date_from) {
        const { start } = getUtcRangeForLocalDate(query.date_from, timezone);
        baseQb.andWhere('booking.start_at_utc >= :dateFrom', {
          dateFrom: start,
        });
      }

      if (query.date_to) {
        const { end } = getUtcRangeForLocalDate(query.date_to, timezone);
        baseQb.andWhere('booking.start_at_utc < :dateTo', {
          dateTo: end,
        });
      }
    }

    if (query.q?.trim()) {
      const queryText = `%${query.q.trim()}%`;

      baseQb.andWhere(
        new Brackets((subQb) => {
          subQb
            .where("COALESCE(booking.customer_name, '') ILIKE :queryText", {
              queryText,
            })
            .orWhere("COALESCE(booking.customer_email, '') ILIKE :queryText", {
              queryText,
            })
            .orWhere("COALESCE(booking.customer_phone, '') ILIKE :queryText", {
              queryText,
            })
            .orWhere("COALESCE(booking.customer_phone_national_number, '') ILIKE :queryText", {
              queryText,
            })
            .orWhere("COALESCE(booking.customer_phone_e164, '') ILIKE :queryText", {
              queryText,
            })
            .orWhere(
              `EXISTS (
                SELECT 1
                FROM employees employee_search
                WHERE employee_search.id = booking.employee_id
                  AND employee_search.tenant_id = booking.tenant_id
                  AND COALESCE(employee_search.name, '') ILIKE :queryText
              )`,
              {
                queryText,
              },
            )
            .orWhere(
              `EXISTS (
                SELECT 1
                FROM booking_items booking_item_search
                WHERE booking_item_search.booking_id = booking.id
                  AND COALESCE(booking_item_search.service_name_snapshot, '') ILIKE :queryText
              )`,
              {
                queryText,
              },
            );
        }),
      );
    }

    const total = await baseQb.clone().getCount();
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const pagedBookingIdsRaw = await baseQb
      .clone()
      .select('booking.id', 'id')
      .orderBy(
        sort === 'start_asc' ? 'booking.start_at_utc' : 'booking.created_at',
        sort === 'start_asc' ? 'ASC' : 'DESC',
      )
      .addOrderBy('booking.id', sort === 'start_asc' ? 'ASC' : 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<{ id: string }>();

    const bookingIds = pagedBookingIdsRaw.map((row) => row.id);

    if (bookingIds.length === 0) {
      return {
        data: [],
        pagination: {
          page,
          limit,
          total,
          total_pages: totalPages,
        },
        summary: { today_count: todayCount },
      };
    }

    const rows = await this.bookingsRepository
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.employee', 'employee')
      .leftJoinAndSelect('booking.tenant', 'tenant')
      .leftJoinAndSelect('booking.items', 'items')
      .where('booking.id IN (:...bookingIds)', { bookingIds })
      .orderBy(
        sort === 'start_asc' ? 'booking.start_at_utc' : 'booking.created_at',
        sort === 'start_asc' ? 'ASC' : 'DESC',
      )
      .addOrderBy('booking.id', sort === 'start_asc' ? 'ASC' : 'DESC')
      .addOrderBy('items.sort_order', 'ASC')
      .getMany();

    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const orderedRows = bookingIds
      .map((bookingId) => rowsById.get(bookingId))
      .filter((row): row is Booking => Boolean(row));

    return {
      data: orderedRows,
      pagination: {
        page,
        limit,
        total,
        total_pages: totalPages,
      },
      summary: { today_count: todayCount },
    };
  }

  async findOne(id: string, currentUser: CurrentJwtUser): Promise<Booking> {
    const tenantId = this.requireTenantId(currentUser);
    return this.findOneByTenantId(id, tenantId);
  }

  async updateStatus(
    id: string,
    dto: UpdateBookingStatusDto,
    currentUser: CurrentJwtUser,
  ): Promise<Booking> {
    const tenantId = this.requireTenantId(currentUser);
    const nextStatus = dto.status;
    const cancellationReason = dto.cancellation_reason?.trim() || null;
    const isCancellationStatus = this.isCancellationStatus(nextStatus);
    const result = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, tenantId);
      const booking = await manager
        .getRepository(Booking)
        .createQueryBuilder('booking')
        .setLock('pessimistic_write', undefined, ['booking'])
        .where('booking.id = :id', { id })
        .andWhere('booking.tenant_id = :tenantId', { tenantId })
        .getOne();
      if (!booking) {
        throw new NotFoundException('No se encontrÃ³ la cita');
      }

      const previousStatus = booking.status;
      if (previousStatus === nextStatus) {
        return { booking, previousStatus, changed: false };
      }

      const allowedTransitions =
        BOOKING_STATUS_TRANSITIONS[previousStatus as keyof typeof BOOKING_STATUS_TRANSITIONS];
      if (!allowedTransitions?.includes(nextStatus)) {
        throw new ConflictException(
          `No se puede cambiar la cita de ${this.formatBookingStatusLabel(previousStatus)} a ${this.formatBookingStatusLabel(nextStatus)}.`,
        );
      }
      if (isCancellationStatus && !cancellationReason) {
        throw new BadRequestException(
          'Debes indicar el motivo al cancelar una cita o marcarla como no asistida.',
        );
      }
      if (!isCancellationStatus && cancellationReason) {
        throw new BadRequestException(
          'El motivo de cancelación solo puede enviarse para citas canceladas o no asistidas',
        );
      }

      booking.status = nextStatus;
      if (nextStatus === 'COMPLETED') {
        booking.completed_at_utc = new Date();
        booking.completed_by_user_id = currentUser.sub;
        booking.cancelled_at_utc = null;
        booking.cancelled_by_user_id = null;
        booking.cancellation_reason = null;
      } else if (isCancellationStatus) {
        booking.cancelled_at_utc = new Date();
        booking.cancelled_by_user_id = currentUser.sub;
        booking.cancellation_reason = cancellationReason;
        booking.completed_at_utc = null;
        booking.completed_by_user_id = null;
      } else {
        booking.completed_at_utc = null;
        booking.completed_by_user_id = null;
        booking.cancelled_at_utc = null;
        booking.cancelled_by_user_id = null;
        booking.cancellation_reason = null;
      }

      const updated = await manager.getRepository(Booking).save(booking);
      if (updated.customer_id)
        await this.customersService?.refreshCustomerStats(updated.customer_id, manager);
      await this.auditService.log(
        {
          actor_user_id: currentUser.sub,
          tenant_id: updated.tenant_id,
          action: 'BOOKING_STATUS_UPDATED',
          entity: 'booking',
          entity_id: updated.id,
          metadata: {
            previous_status: previousStatus,
            status: updated.status,
            cancellation_reason: updated.cancellation_reason,
          },
        },
        manager,
      );
      return { booking: updated, previousStatus, changed: true };
    });

    if (!result.changed) {
      return this.findOneByTenantId(result.booking.id, tenantId);
    }
    const updated = result.booking;

    const hydratedBooking = await this.findOneByTenantId(updated.id, updated.tenant_id);

    if (nextStatus === 'CONFIRMED') {
      void this.notificationsService.sendBookingLifecycleNotifications(
        hydratedBooking,
        'BOOKING_CONFIRMED',
      );
    } else if (nextStatus === 'COMPLETED') {
      void this.notificationsService.sendBookingLifecycleNotifications(
        hydratedBooking,
        'BOOKING_COMPLETED',
      );
    } else if (isCancellationStatus) {
      void this.notificationsService.sendBookingLifecycleNotifications(
        hydratedBooking,
        'BOOKING_CANCELLED',
      );
    }

    return hydratedBooking;
  }

  async rescheduleBooking(
    id: string,
    dto: RescheduleBookingDto,
    currentUser: CurrentJwtUser,
  ): Promise<Booking> {
    const tenantId = this.requireTenantId(currentUser);
    return this.rescheduleBookingByTenantId(id, dto, tenantId, currentUser.sub);
  }

  async findPublicBookingManagementByToken(token: string): Promise<PublicBookingManagement> {
    const booking = await this.findBookingByManagementToken(token);
    return this.toPublicBookingManagement(booking);
  }

  async getPublicBookingManagementAvailability(
    token: string,
    query: Pick<AvailabilityQueryDto, 'date' | 'timezone'>,
  ): Promise<{
    employee_id: string;
    date: string;
    timezone: string;
    slot_interval_minutes: number;
    required_duration_minutes: number;
    service_ids: string[];
    slots: Array<{
      start_at_utc: string;
      end_at_utc: string;
      slot_capacity: number;
      occupied_capacity: number;
      available_capacity: number;
      requested_party_size: number;
    }>;
  }> {
    const booking = await this.findBookingByManagementToken(token);
    const serviceIds = this.uniqueIds(booking.items.map((item) => item.service_id));
    if (serviceIds.length !== 1) {
      throw new BadRequestException(
        'Esta cita no se puede reprogramar automáticamente porque no tiene un único servicio asociado.',
      );
    }

    const availability = await this.computeAvailability({
      tenantId: booking.tenant_id,
      locationId: booking.location_id!,
      employeeId: booking.employee_id,
      serviceIds,
      date: query.date,
      timezone: query.timezone,
      partySize: this.normalizePartySize(booking.party_size),
      excludeBookingId: booking.id,
      contract: booking.items[0],
    });

    return {
      employee_id: availability.employee_id,
      date: availability.date,
      timezone: availability.timezone,
      slot_interval_minutes: availability.slot_interval_minutes,
      required_duration_minutes: availability.required_duration_minutes,
      service_ids: availability.service_ids,
      slots: availability.slots.map((slot) => ({
        start_at_utc: slot.start_at_utc.toISOString(),
        end_at_utc: slot.end_at_utc.toISOString(),
        slot_capacity: slot.slot_capacity,
        occupied_capacity: slot.occupied_capacity,
        available_capacity: slot.available_capacity,
        requested_party_size: slot.requested_party_size,
      })),
    };
  }

  async reschedulePublicBookingByManagementToken(
    token: string,
    dto: ReschedulePublicBookingDto,
    requestKey?: string,
  ): Promise<PublicBookingManagement> {
    const booking = await this.findBookingByManagementToken(token);
    const updated = await this.rescheduleBookingByTenantId(
      booking.id,
      dto,
      booking.tenant_id,
      null,
      requestKey,
    );
    return this.toPublicBookingManagement(updated);
  }

  async updatePublicBookingDetailsByManagementToken(
    token: string,
    dto: Omit<UpdatePublicBookingDetailsDto, 'captcha_token'>,
  ): Promise<PublicBookingManagement> {
    const booking = await this.findBookingByManagementToken(token);
    if (
      !BOOKING_BLOCKING_STATUSES.includes(
        booking.status as (typeof BOOKING_BLOCKING_STATUSES)[number],
      )
    ) {
      throw new ConflictException('Solo puedes modificar los datos de una cita activa.');
    }

    const normalizedPhone = normalizePhoneInput({
      countryIso2: dto.customer_phone_country_iso2,
      nationalNumber: dto.customer_phone_national_number,
      fieldLabel: 'teléfono del cliente',
    });
    booking.customer_name = dto.customer_name.trim();
    booking.customer_email = dto.customer_email.trim().toLowerCase();
    booking.customer_phone = normalizedPhone.display;
    booking.customer_phone_country_iso2 = normalizedPhone.countryIso2;
    booking.customer_phone_national_number = normalizedPhone.nationalNumber;
    booking.customer_phone_e164 = normalizedPhone.e164;
    booking.notes = dto.notes?.trim() || null;

    const updated = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, booking.tenant_id);
      const current = await manager
        .getRepository(Booking)
        .createQueryBuilder('booking')
        .setLock('pessimistic_write', undefined, ['booking'])
        .leftJoinAndSelect('booking.items', 'items')
        .where('booking.id = :id', { id: booking.id })
        .andWhere('booking.tenant_id = :tenantId', { tenantId: booking.tenant_id })
        .getOne();
      if (!current || !['PENDING', 'CONFIRMED'].includes(current.status))
        throw new ConflictException('Solo puedes modificar los datos de una cita activa.');
      const previousCustomerId = current.customer_id;
      Object.assign(current, {
        customer_name: booking.customer_name,
        customer_email: booking.customer_email,
        customer_phone: booking.customer_phone,
        customer_phone_country_iso2: booking.customer_phone_country_iso2,
        customer_phone_national_number: booking.customer_phone_national_number,
        customer_phone_e164: booking.customer_phone_e164,
        notes: booking.notes,
      });
      const saved = await manager.getRepository(Booking).save(current);
      await this.customersService?.reconcileBooking(saved, previousCustomerId, manager);
      await this.auditService.log(
        {
          actor_user_id: null,
          tenant_id: saved.tenant_id,
          action: 'BOOKING_DETAILS_UPDATED',
          entity: 'booking',
          entity_id: saved.id,
          metadata: { source: 'PUBLIC_MANAGEMENT' },
        },
        manager,
      );
      return saved;
    });
    return this.toPublicBookingManagement(
      await this.findOneByTenantId(updated.id, updated.tenant_id),
    );
  }

  private async rescheduleBookingByTenantId(
    id: string,
    dto: RescheduleBookingDto,
    tenantId: string,
    actorUserId: string | null,
    requestKey?: string,
  ): Promise<Booking> {
    const requestedStartAt = new Date(dto.start_at_utc);
    if (Number.isNaN(requestedStartAt.getTime())) {
      throw new BadRequestException('La nueva fecha de la cita no es válida.');
    }

    const booking = await this.findOneByTenantId(id, tenantId);
    if (requestKey) {
      const [previous] = await this.dataSource.query<Array<{ requested_start: Date }>>(
        'SELECT requested_start FROM booking_reschedule_requests WHERE booking_id=$1::uuid AND request_key=$2',
        [id, requestKey],
      );
      if (previous) {
        if (new Date(previous.requested_start).getTime() !== requestedStartAt.getTime())
          throw new ConflictException(
            'Esta clave de idempotencia ya se utilizó para otro horario.',
          );
        return booking;
      }
    }
    if (!['PENDING', 'CONFIRMED'].includes(booking.status)) {
      throw new ConflictException('Solo puedes reprogramar citas pendientes o confirmadas.');
    }

    const serviceIds = this.uniqueIds(booking.items.map((item) => item.service_id));
    if (serviceIds.length !== 1) {
      throw new BadRequestException(
        'Esta cita no se puede reprogramar automáticamente porque no tiene un único servicio asociado.',
      );
    }

    const selectedServices = (await this.resolveActiveServices(tenantId, serviceIds)).map(
      (service) => this.withBookingContract(service, booking.items[0]),
    );
    const selectedService = selectedServices[0];
    const employee = await this.findTenantEmployee(booking.employee_id, tenantId, true);
    this.assertEmployeeOffersAllServices(employee, serviceIds);

    const partySize = this.normalizePartySize(booking.party_size);
    this.assertPartySizeAllowed(selectedService, partySize);

    const timezone = employee.schedule_timezone || 'UTC';
    this.assertValidTimezone(timezone);
    const localDate = formatDateInTimeZone(requestedStartAt, timezone);
    const availability = await this.computeAvailability({
      tenantId,
      locationId: booking.location_id!,
      employeeId: employee.id,
      serviceIds,
      date: localDate,
      timezone,
      partySize,
      excludeBookingId: booking.id,
      contract: booking.items[0],
    });

    const matchedSlot = availability.slots.find(
      (slot) => slot.start_at_utc.getTime() === requestedStartAt.getTime(),
    );
    if (!matchedSlot) {
      throw new ConflictException('El nuevo horario seleccionado ya no está disponible.');
    }

    const bufferBeforeMinutes = this.getTotalBufferBeforeMinutes(selectedServices);
    const bufferAfterMinutes = this.getTotalBufferAfterMinutes(selectedServices);
    const nextStartAt = matchedSlot.start_at_utc;
    const nextEndAt = matchedSlot.end_at_utc;
    const nextBusyStartAt = new Date(nextStartAt.getTime() - bufferBeforeMinutes * 60 * 1000);
    const nextBusyEndAt = new Date(nextEndAt.getTime() + bufferAfterMinutes * 60 * 1000);

    const result = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, tenantId);
      if (requestKey) {
        await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
          `reschedule:${id}:${requestKey}`,
        ]);
        const [previous] = await manager.query<Array<{ requested_start: Date }>>(
          'SELECT requested_start FROM booking_reschedule_requests WHERE booking_id=$1::uuid AND request_key=$2',
          [id, requestKey],
        );
        if (previous) {
          if (new Date(previous.requested_start).getTime() !== requestedStartAt.getTime())
            throw new ConflictException(
              'Esta clave de idempotencia ya se utilizó para otro horario.',
            );
          return {
            booking,
            previousStartAt: booking.start_at_utc,
            previousEndAt: booking.end_at_utc,
            replayed: true,
          };
        }
      }
      const fresh = await this.computeAvailability({
        tenantId,
        locationId: booking.location_id!,
        employeeId: employee.id,
        serviceIds,
        date: localDate,
        partySize,
        excludeBookingId: booking.id,
        contract: booking.items[0],
      });
      if (
        !fresh.slots.some(
          (slot) =>
            slot.start_at_utc.getTime() === nextStartAt.getTime() &&
            slot.end_at_utc.getTime() === nextEndAt.getTime(),
        )
      )
        throw new ConflictException(
          'La disponibilidad cambió. Actualiza los horarios y vuelve a intentarlo.',
        );
      const lockedBooking = await manager
        .getRepository(Booking)
        .createQueryBuilder('booking')
        .setLock('pessimistic_write', undefined, ['booking'])
        .leftJoinAndSelect('booking.items', 'items')
        .where('booking.id = :id', { id })
        .andWhere('booking.tenant_id = :tenantId', { tenantId })
        .getOne();

      if (!lockedBooking) {
        throw new NotFoundException('No se encontró la cita');
      }
      if (!['PENDING', 'CONFIRMED'].includes(lockedBooking.status)) {
        throw new ConflictException('Solo puedes reprogramar citas pendientes o confirmadas.');
      }

      const lockedService = await manager
        .getRepository(Service)
        .createQueryBuilder('service')
        .setLock('pessimistic_read')
        .where('service.id = :serviceId', { serviceId: selectedService.id })
        .andWhere('service.tenant_id = :tenantId', { tenantId })
        .andWhere('service.is_active = true')
        .getOne();
      if (!lockedService) {
        throw new ConflictException('El servicio ya no está disponible.');
      }
      this.assertPartySizeAllowed(lockedService, partySize);

      const lockedEmployee = await manager
        .getRepository(Employee)
        .createQueryBuilder('employee')
        .setLock('pessimistic_write')
        .where('employee.id = :employeeId', { employeeId: employee.id })
        .andWhere('employee.tenant_id = :tenantId', { tenantId })
        .andWhere('employee.is_active = true')
        .getOne();
      if (!lockedEmployee) {
        throw new BadRequestException('El profesional está inactivo o no disponible');
      }

      const overlappingBookings = await manager
        .getRepository(Booking)
        .createQueryBuilder('booking')
        .setLock('pessimistic_write', undefined, ['booking'])
        .leftJoinAndSelect('booking.items', 'items')
        .where('booking.tenant_id = :tenantId', { tenantId })
        .andWhere('booking.employee_id = :employeeId', {
          employeeId: employee.id,
        })
        .andWhere('booking.id <> :id', { id: lockedBooking.id })
        .andWhere('booking.status IN (:...statuses)', {
          statuses: [...BOOKING_BLOCKING_STATUSES],
        })
        .andWhere('booking.busy_start_at_utc < :busyEndAt', {
          busyEndAt: nextBusyEndAt,
        })
        .andWhere('booking.busy_end_at_utc > :busyStartAt', {
          busyStartAt: nextBusyStartAt,
        })
        .getMany();

      if (
        !this.hasCapacityForRequestedSlot({
          bookings: overlappingBookings,
          serviceId: selectedService.id,
          partySize,
          maxCapacity: this.getServiceSlotCapacity(lockedService),
          startAt: nextBusyStartAt,
          endAt: nextBusyEndAt,
          sessionStartAt: nextStartAt,
          sessionEndAt: nextEndAt,
        })
      ) {
        throw new ConflictException('El nuevo horario seleccionado ya no está disponible.');
      }

      const previousStartAt = lockedBooking.start_at_utc;
      const previousEndAt = lockedBooking.end_at_utc;
      lockedBooking.start_at_utc = nextStartAt;
      lockedBooking.end_at_utc = nextEndAt;
      lockedBooking.busy_start_at_utc = nextBusyStartAt;
      lockedBooking.busy_end_at_utc = nextBusyEndAt;
      if (lockedBooking.management_token_hash) {
        lockedBooking.management_token_expires_at = new Date(
          Math.max(Date.now(), nextEndAt.getTime()) + 30 * 86400000,
        );
      }

      const updated = await manager.getRepository(Booking).save(lockedBooking);
      if (updated.customer_id)
        await this.customersService?.refreshCustomerStats(updated.customer_id, manager);
      await this.auditService.log(
        {
          actor_user_id: actorUserId,
          tenant_id: tenantId,
          action: 'BOOKING_RESCHEDULED',
          entity: 'booking',
          entity_id: updated.id,
          metadata: {
            previous_start_at_utc: previousStartAt,
            previous_end_at_utc: previousEndAt,
            start_at_utc: updated.start_at_utc,
            end_at_utc: updated.end_at_utc,
          },
        },
        manager,
      );
      if (requestKey)
        await manager.query(
          'INSERT INTO booking_reschedule_requests (booking_id,request_key,requested_start) VALUES ($1::uuid,$2,$3)',
          [id, requestKey, requestedStartAt],
        );
      return { booking: updated, previousStartAt, previousEndAt };
    });

    if (result.replayed) return this.findOneByTenantId(id, tenantId);

    const hydrated = await this.findOneByTenantId(result.booking.id, tenantId);
    void this.notificationsService.sendBookingLifecycleNotifications(
      hydrated,
      'BOOKING_RESCHEDULED',
    );
    return hydrated;
  }

  private async createBookingForTenant(
    tenantId: string,
    dto: BookingCreationDtoLike,
    options: CreateBookingOptions,
  ): Promise<Booking> {
    await this.billingService?.assertWithinLimit(tenantId, 'monthly_bookings');
    const serviceIds = this.uniqueIds(dto.service_ids);
    const location = dto.location_id
      ? await this.dataSource
          .getRepository(Location)
          .findOneBy({ id: dto.location_id, tenant_id: tenantId, is_active: true })
      : await this.dataSource
          .getRepository(Location)
          .findOneBy({ tenant_id: tenantId, is_primary: true, is_active: true });
    if (!location) throw new BadRequestException('Selecciona una sucursal activa.');
    if (options.source === 'WEB' && !location.is_public)
      throw new NotFoundException('La sucursal no está disponible para reservas públicas.');
    if (serviceIds.length > 1) {
      throw new BadRequestException('Solo se permite un servicio por cita');
    }
    const selectedServices = await this.resolveActiveServices(tenantId, serviceIds);
    const selectedService = selectedServices[0];
    if (!selectedService) {
      throw new BadRequestException('Debes seleccionar al menos un servicio');
    }
    const partySize = this.normalizePartySize(dto.party_size);
    this.assertPartySizeAllowed(selectedService, partySize);

    const employee = await this.findTenantEmployee(dto.employee_id, tenantId, true);
    this.assertEmployeeOffersAllServices(employee, serviceIds);
    const [employeeAtLocation, serviceAtLocation] = await Promise.all([
      this.dataSource.query<Array<{ exists: number }>>(
        `SELECT 1 FROM employee_locations WHERE employee_id=$1::uuid AND location_id=$2::uuid AND is_active=true`,
        [employee.id, location.id],
      ),
      this.dataSource.query<Array<{ exists: number }>>(
        `SELECT 1 FROM service_locations WHERE service_id=$1::uuid AND location_id=$2::uuid AND is_active=true`,
        [selectedService.id, location.id],
      ),
    ]);
    if (!employeeAtLocation.length)
      throw new BadRequestException('El profesional no está asignado a esta sucursal.');
    if (!serviceAtLocation.length)
      throw new BadRequestException('El servicio no está disponible en esta sucursal.');

    const startAt = new Date(dto.start_at_utc);
    if (Number.isNaN(startAt.getTime())) {
      throw new BadRequestException('start_at_utc de la cita es inválido');
    }

    const timezone = employee.schedule_timezone || 'UTC';
    this.assertValidTimezone(timezone);
    const totalDurationMinutes = this.getTotalDurationMinutes(selectedServices);
    const bufferBeforeMinutes = this.getTotalBufferBeforeMinutes(selectedServices);
    const bufferAfterMinutes = this.getTotalBufferAfterMinutes(selectedServices);

    const endAt = new Date(startAt.getTime() + totalDurationMinutes * 60 * 1000);
    let busyStartAt = new Date(startAt.getTime() - bufferBeforeMinutes * 60 * 1000);
    let busyEndAt = new Date(endAt.getTime() + bufferAfterMinutes * 60 * 1000);

    if (endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException('Duración de cita inválida');
    }

    const defaultBookingStatus =
      options.creationMode === 'MANUAL'
        ? startAt.getTime() < Date.now()
          ? 'COMPLETED'
          : 'PENDING'
        : selectedServices.some((service) => service.requires_confirmation)
          ? 'PENDING'
          : 'CONFIRMED';
    let bookingStatus = options.status ?? defaultBookingStatus;
    const cancellationReason = options.cancellationReason?.trim() || null;
    this.assertValidCreationStatus(bookingStatus, cancellationReason);

    let shouldRequireActiveEmployee =
      options.creationMode === 'SLOT' ||
      (this.isBlockingStatus(bookingStatus) && endAt.getTime() > Date.now());

    let persistedStartAt = startAt;
    let persistedEndAt = endAt;

    if (options.creationMode === 'SLOT') {
      const localDate = formatDateInTimeZone(startAt, timezone);
      const availability = await this.computeAvailability({
        tenantId,
        locationId: location.id,
        employeeId: employee.id,
        serviceIds,
        date: localDate,
        timezone,
        partySize,
      });

      const matchedSlot = availability.slots.find(
        (slot) => slot.start_at_utc.getTime() === startAt.getTime(),
      );
      if (!matchedSlot) {
        throw new ConflictException('El horario seleccionado no está disponible');
      }

      persistedStartAt = matchedSlot.start_at_utc;
      persistedEndAt = matchedSlot.end_at_utc;
      busyStartAt = new Date(persistedStartAt.getTime() - bufferBeforeMinutes * 60 * 1000);
      busyEndAt = new Date(persistedEndAt.getTime() + bufferAfterMinutes * 60 * 1000);
    } else if (
      !options.allowOverlap &&
      this.shouldValidateManualAvailability(bookingStatus, persistedEndAt)
    ) {
      await this.assertManualBookingRangeAvailable({
        tenantId,
        locationId: location.id,
        employeeId: employee.id,
        startAt: persistedStartAt,
        endAt: persistedEndAt,
        busyStartAt,
        busyEndAt,
        timezone,
      });
    }

    const normalizedCustomerPhone = normalizePhoneInput({
      countryIso2: dto.customer_phone_country_iso2,
      nationalNumber: dto.customer_phone_national_number,
      legacyPhone: dto.customer_phone,
      fieldLabel: 'teléfono del cliente',
    });

    const managementToken = this.generateBookingManagementToken(persistedEndAt);

    const transactionResult = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM billing_accounts WHERE tenant_id=$1::uuid FOR UPDATE', [
        tenantId,
      ]);
      if (options.idempotencyKey) {
        await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
          `${tenantId}:${options.idempotencyKey}`,
        ]);
        const existingBooking = await manager.getRepository(Booking).findOne({
          where: {
            tenant_id: tenantId,
            idempotency_key: options.idempotencyKey,
          },
        });
        if (existingBooking) {
          return { booking: existingBooking, created: false };
        }
      }

      await this.billingService?.assertWithinLimit(tenantId, 'monthly_bookings');
      const currentLocation = await this.requireOperationalLocation(tenantId, location.id);
      if (options.source === 'WEB' && !currentLocation.is_public)
        throw new NotFoundException('La sucursal no está disponible para reservas públicas.');
      if (options.creationMode === 'SLOT') {
        const fresh = await this.computeAvailability({
          tenantId,
          locationId: location.id,
          employeeId: employee.id,
          serviceIds,
          date: formatDateInTimeZone(startAt, timezone),
          partySize,
        });
        if (
          !fresh.slots.some(
            (slot) =>
              slot.start_at_utc.getTime() === persistedStartAt.getTime() &&
              slot.end_at_utc.getTime() === persistedEndAt.getTime(),
          )
        )
          throw new ConflictException(
            'La disponibilidad cambió. Actualiza los horarios y vuelve a intentarlo.',
          );
      } else if (
        !options.allowOverlap &&
        this.shouldValidateManualAvailability(bookingStatus, persistedEndAt)
      ) {
        await this.assertManualBookingRangeAvailable({
          tenantId,
          locationId: location.id,
          employeeId: employee.id,
          startAt: persistedStartAt,
          endAt: persistedEndAt,
          busyStartAt,
          busyEndAt,
          timezone,
        });
      }
      const lockedService = await manager
        .getRepository(Service)
        .createQueryBuilder('service')
        .setLock('pessimistic_read')
        .where('service.id = :serviceId', { serviceId: selectedService.id })
        .andWhere('service.tenant_id = :tenantId', { tenantId })
        .andWhere('service.is_active = true')
        .getOne();
      if (!lockedService) {
        throw new ConflictException('El servicio ya no está disponible.');
      }
      this.assertPartySizeAllowed(lockedService, partySize);
      const payment = selectPayment(
        paymentChoices(
          lockedService,
          await manager.find(PaymentMethod, { where: { tenant_id: tenantId } }),
        ),
        dto,
      );
      if (payment.requires_confirmation) {
        if (options.status && options.status !== 'PENDING' && options.status !== 'CONFIRMED')
          throw new BadRequestException(
            'Este método requiere crear la cita pendiente y confirmarla antes de cambiar su estado.',
          );
        if (
          options.creationMode === 'MANUAL' &&
          !options.allowOverlap &&
          !this.shouldValidateManualAvailability(bookingStatus, persistedEndAt) &&
          this.shouldValidateManualAvailability('PENDING', persistedEndAt)
        )
          await this.assertManualBookingRangeAvailable({
            tenantId,
            locationId: location.id,
            employeeId: employee.id,
            startAt: persistedStartAt,
            endAt: persistedEndAt,
            busyStartAt,
            busyEndAt,
            timezone,
          });
        bookingStatus = 'PENDING';
        shouldRequireActiveEmployee = true;
      }
      const lockedTotalPrice = calculateLineTotal(
        payment.unit_price,
        partySize,
        lockedService.pricing_model ?? 'FLAT',
      );
      if (Number(lockedTotalPrice) > 99999999.99)
        throw new BadRequestException('El total supera el importe máximo permitido.');
      if (options.status === undefined && options.creationMode !== 'MANUAL') {
        bookingStatus =
          lockedService.requires_confirmation || payment.requires_confirmation
            ? 'PENDING'
            : 'CONFIRMED';
        shouldRequireActiveEmployee = true;
      }

      const employeeLocked = await manager
        .getRepository(Employee)
        .createQueryBuilder('employee')
        .setLock('pessimistic_write')
        .where('employee.id = :employeeId', { employeeId: employee.id })
        .andWhere('employee.tenant_id = :tenantId', { tenantId })
        .getOne();

      if (!employeeLocked || (shouldRequireActiveEmployee && !employeeLocked.is_active)) {
        throw new BadRequestException('El profesional está inactivo o no disponible');
      }

      if (this.isBlockingStatus(bookingStatus)) {
        const overlappingBookings = await manager.getRepository(Booking).find({
          where: {
            tenant_id: tenantId,
            employee_id: employee.id,
            status: In([...BOOKING_BLOCKING_STATUSES]),
            busy_start_at_utc: LessThan(busyEndAt),
            busy_end_at_utc: MoreThan(busyStartAt),
          },
          relations: {
            items: true,
          },
        });

        if (
          !this.hasCapacityForRequestedSlot({
            bookings: overlappingBookings,
            serviceId: selectedService.id,
            partySize,
            maxCapacity: this.getServiceSlotCapacity(lockedService),
            startAt: busyStartAt,
            endAt: busyEndAt,
            sessionStartAt: persistedStartAt,
            sessionEndAt: persistedEndAt,
            allowOverlap: options.allowOverlap ?? false,
          })
        ) {
          throw new ConflictException(
            options.creationMode === 'SLOT'
              ? 'El horario seleccionado ya no está disponible.'
              : 'El horario seleccionado se solapa con una cita activa.',
          );
        }
      }

      if (
        options.creationMode === 'MANUAL' &&
        this.isBlockingStatus(bookingStatus) &&
        !options.allowOverlap &&
        persistedEndAt.getTime() > Date.now()
      ) {
        const overlappingTimeOff = await manager.getRepository(EmployeeTimeOff).findOne({
          where: {
            tenant_id: tenantId,
            employee_id: employee.id,
            is_active: true,
            start_at_utc: LessThan(persistedEndAt),
            end_at_utc: MoreThan(persistedStartAt),
          },
        });

        if (overlappingTimeOff) {
          throw new ConflictException(
            'El horario seleccionado se solapa con una ausencia del profesional.',
          );
        }
      }

      const lifecycleFields = this.buildInitialLifecycleFields(
        bookingStatus,
        persistedStartAt,
        persistedEndAt,
        options.actorUserId,
        cancellationReason,
      );

      const created = manager.getRepository(Booking).create({
        tenant_id: tenantId,
        location_id: location.id,
        idempotency_key: options.idempotencyKey ?? null,
        management_token_hash: managementToken.hash,
        management_token_expires_at: managementToken.expiresAt,
        employee_id: employee.id,
        start_at_utc: persistedStartAt,
        end_at_utc: persistedEndAt,
        busy_start_at_utc: busyStartAt,
        busy_end_at_utc: busyEndAt,
        status: bookingStatus,
        completed_at_utc: lifecycleFields.completed_at_utc,
        completed_by_user_id: lifecycleFields.completed_by_user_id,
        cancelled_at_utc: lifecycleFields.cancelled_at_utc,
        cancelled_by_user_id: lifecycleFields.cancelled_by_user_id,
        cancellation_reason: lifecycleFields.cancellation_reason,
        total_duration_minutes: totalDurationMinutes,
        party_size: partySize,
        total_price: lockedTotalPrice,
        currency: payment.currency,
        payment_snapshot: payment,
        customer_name: dto.customer_name.trim(),
        customer_email: dto.customer_email?.trim().toLowerCase() ?? null,
        customer_phone: normalizedCustomerPhone.display,
        customer_phone_country_iso2: normalizedCustomerPhone.countryIso2,
        customer_phone_national_number: normalizedCustomerPhone.nationalNumber,
        customer_phone_e164: normalizedCustomerPhone.e164,
        notes: dto.notes?.trim() ?? null,
        source: options.source,
        created_by_user_id: options.actorUserId,
        items: [lockedService].map((service, index) =>
          manager.getRepository(BookingItem).create({
            service_id: service.id,
            service_name_snapshot: service.name,
            duration_minutes_snapshot: service.duration_minutes,
            buffer_before_minutes_snapshot: service.buffer_before_minutes,
            buffer_after_minutes_snapshot: service.buffer_after_minutes,
            price_snapshot: payment.unit_price,
            pricing_model_snapshot: service.pricing_model ?? 'FLAT',
            unit_price_snapshot: payment.unit_price,
            quantity_snapshot: partySize,
            line_total_snapshot: lockedTotalPrice,
            currency_snapshot: payment.currency,
            instructions_snapshot: service.instructions?.trim() || null,
            sort_order: index,
          }),
        ),
      });

      const saved = await manager.getRepository(Booking).save(created);
      await this.customersService?.reconcileBooking(saved, undefined, manager);
      await this.auditService.log(
        {
          actor_user_id: options.actorUserId ?? null,
          tenant_id: tenantId,
          action: options.creationMode === 'MANUAL' ? 'BOOKING_MANUAL_CREATED' : 'BOOKING_CREATED',
          entity: 'booking',
          entity_id: saved.id,
          metadata: {
            employee_id: saved.employee_id,
            service_ids: serviceIds,
            start_at_utc: saved.start_at_utc.toISOString(),
            end_at_utc: saved.end_at_utc.toISOString(),
            status: saved.status,
            source: saved.source,
            creation_mode: options.creationMode,
            allow_overlap: options.allowOverlap ?? false,
            party_size: saved.party_size,
          },
        },
        manager,
      );
      return { booking: saved, created: true };
    });
    const booking = transactionResult.booking;

    const hydratedBooking = await this.findOneByTenantId(booking.id, tenantId);

    if (
      transactionResult.created &&
      options.sendCreateNotifications &&
      ['PENDING', 'CONFIRMED'].includes(hydratedBooking.status)
    ) {
      const sendNotificationsPromise = this.notificationsService.sendBookingLifecycleNotifications(
        hydratedBooking,
        'BOOKING_CREATED',
        { managementToken: managementToken.token },
      );

      if (options.waitForCreateNotifications) {
        await sendNotificationsPromise;
      } else {
        void sendNotificationsPromise;
      }
    }

    return hydratedBooking;
  }

  private assertValidCreationStatus(
    status: BookingStatus,
    cancellationReason: string | null,
  ): void {
    if (!BOOKING_STATUSES.includes(status)) {
      throw new BadRequestException('Estado de cita inválido');
    }

    if (this.isCancellationStatus(status) && !cancellationReason) {
      throw new BadRequestException(
        'Debes indicar el motivo al crear una cita cancelada o marcada como no asistida.',
      );
    }

    if (!this.isCancellationStatus(status) && cancellationReason) {
      throw new BadRequestException(
        'El motivo de cancelación solo puede enviarse para citas canceladas o no asistidas',
      );
    }
  }

  private buildInitialLifecycleFields(
    status: BookingStatus,
    startAt: Date,
    endAt: Date,
    actorUserId: string | null,
    cancellationReason: string | null,
  ): Pick<
    Booking,
    | 'completed_at_utc'
    | 'completed_by_user_id'
    | 'cancelled_at_utc'
    | 'cancelled_by_user_id'
    | 'cancellation_reason'
  > {
    if (status === 'COMPLETED') {
      return {
        completed_at_utc: new Date(Math.min(Date.now(), endAt.getTime())),
        completed_by_user_id: actorUserId,
        cancelled_at_utc: null,
        cancelled_by_user_id: null,
        cancellation_reason: null,
      };
    }

    if (this.isCancellationStatus(status)) {
      return {
        completed_at_utc: null,
        completed_by_user_id: null,
        cancelled_at_utc: new Date(Math.min(Date.now(), startAt.getTime())),
        cancelled_by_user_id: actorUserId,
        cancellation_reason: cancellationReason,
      };
    }

    return {
      completed_at_utc: null,
      completed_by_user_id: null,
      cancelled_at_utc: null,
      cancelled_by_user_id: null,
      cancellation_reason: null,
    };
  }

  private shouldValidateManualAvailability(status: BookingStatus, endAt: Date): boolean {
    return this.isBlockingStatus(status) && endAt.getTime() > Date.now();
  }

  private async assertManualBookingRangeAvailable(input: {
    tenantId: string;
    locationId: string;
    employeeId: string;
    startAt: Date;
    endAt: Date;
    busyStartAt: Date;
    busyEndAt: Date;
    timezone: string;
  }): Promise<void> {
    const location = await this.requireOperationalLocation(input.tenantId, input.locationId);
    const localDate = formatDateInTimeZone(input.startAt, input.timezone);
    const localEndDate = formatDateInTimeZone(new Date(input.endAt.getTime() - 1), input.timezone);

    if (localDate !== localEndDate) {
      throw new ConflictException(
        'Las citas manuales deben mantenerse dentro de un mismo día laboral local',
      );
    }

    const dayOfWeek = getDayOfWeekFromDateString(localDate);
    const [rules, breaks, timeOff] = await Promise.all([
      this.scheduleRulesRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: input.employeeId,
          location_id: input.locationId,
          day_of_week: dayOfWeek,
          is_active: true,
        },
        order: { start_time_local: 'ASC' },
      }),
      this.scheduleBreaksRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: input.employeeId,
          location_id: input.locationId,
          day_of_week: dayOfWeek,
          is_active: true,
        },
        order: { start_time_local: 'ASC' },
      }),
      this.employeeTimeOffRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: input.employeeId,
          is_active: true,
          start_at_utc: LessThan(input.busyEndAt),
          end_at_utc: MoreThan(input.busyStartAt),
        },
      }),
    ]);

    if (rules.length === 0) {
      throw new ConflictException(
        'El horario seleccionado está fuera del horario laboral del profesional.',
      );
    }

    const workIntervals = rules.map((rule) => ({
      start: zonedDateTimeToUtc(
        localDate,
        this.normalizeLocalTime(rule.start_time_local),
        input.timezone,
      ),
      end: zonedDateTimeToUtc(
        localDate,
        this.normalizeLocalTime(rule.end_time_local),
        input.timezone,
      ),
    }));

    const breakIntervals = breaks.map((brk) => ({
      start: zonedDateTimeToUtc(
        localDate,
        this.normalizeLocalTime(brk.start_time_local),
        input.timezone,
      ),
      end: zonedDateTimeToUtc(
        localDate,
        this.normalizeLocalTime(brk.end_time_local),
        input.timezone,
      ),
    }));

    const freeIntervals = subtractIntervals(intersectOpeningHours(workIntervals, location), [
      ...breakIntervals,
      ...timeOff.map((item) => ({
        start: item.start_at_utc,
        end: item.end_at_utc,
      })),
    ]);

    const fits = freeIntervals.some(
      (interval) =>
        interval.start.getTime() <= input.busyStartAt.getTime() &&
        interval.end.getTime() >= input.busyEndAt.getTime(),
    );

    if (!fits) {
      throw new ConflictException(
        'El horario seleccionado está fuera de la disponibilidad o se solapa con la agenda.',
      );
    }
  }

  private async computeAvailability(input: {
    tenantId: string;
    locationId: string;
    employeeId: string;
    serviceIds: string[];
    date: string;
    timezone?: string;
    partySize?: number;
    excludeBookingId?: string;
    contract?: BookingItem;
  }): Promise<{
    employee_id: string;
    date: string;
    timezone: string;
    slot_interval_minutes: number;
    required_duration_minutes: number;
    service_ids: string[];
    slots: Array<{
      start_at_utc: Date;
      end_at_utc: Date;
      slot_capacity: number;
      occupied_capacity: number;
      available_capacity: number;
      requested_party_size: number;
    }>;
  }> {
    const serviceIds = this.uniqueIds(input.serviceIds);
    const location = await this.requireOperationalLocation(input.tenantId, input.locationId);
    const selectedServices = (await this.resolveActiveServices(input.tenantId, serviceIds)).map(
      (service) => this.withBookingContract(service, input.contract),
    );
    const [locationServices, locationEmployee] = await Promise.all([
      this.dataSource.query<Array<{ service_id: string }>>(
        'SELECT service_id FROM service_locations WHERE location_id = $1 AND service_id = ANY($2::uuid[]) AND is_active = true',
        [input.locationId, serviceIds],
      ),
      this.dataSource.query<Array<{ exists: number }>>(
        'SELECT 1 FROM employee_locations WHERE location_id = $1 AND employee_id = $2 AND is_active = true',
        [input.locationId, input.employeeId],
      ),
    ]);
    if (locationServices.length !== serviceIds.length || locationEmployee.length === 0)
      throw new BadRequestException(
        'El profesional o los servicios no están disponibles en esta sucursal.',
      );
    const selectedService = selectedServices[0];
    if (!selectedService) {
      throw new BadRequestException('Debes seleccionar al menos un servicio');
    }
    const partySize = this.normalizePartySize(input.partySize);
    this.assertPartySizeAllowed(selectedService, partySize);

    const employee = await this.findTenantEmployee(input.employeeId, input.tenantId, true);
    this.assertEmployeeOffersAllServices(employee, serviceIds);

    // `date` is an agenda-local date. A display timezone must never reinterpret work hours.
    const timezone = employee.schedule_timezone || 'UTC';
    this.assertValidTimezone(timezone);

    const dayOfWeek = getDayOfWeekFromDateString(input.date);
    const [rules, breaks] = await Promise.all([
      this.scheduleRulesRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: employee.id,
          location_id: input.locationId,
          day_of_week: dayOfWeek,
          is_active: true,
        },
        order: { start_time_local: 'ASC' },
      }),
      this.scheduleBreaksRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: employee.id,
          location_id: input.locationId,
          day_of_week: dayOfWeek,
          is_active: true,
        },
        order: { start_time_local: 'ASC' },
      }),
    ]);

    const totalDurationMinutes = this.getTotalDurationMinutes(selectedServices);
    const bufferBeforeMinutes = this.getTotalBufferBeforeMinutes(selectedServices);
    const bufferAfterMinutes = this.getTotalBufferAfterMinutes(selectedServices);
    const occupiedDurationMinutes = bufferBeforeMinutes + totalDurationMinutes + bufferAfterMinutes;
    // Slots are generated from requested service duration, not from per-employee configuration.
    const slotIntervalMinutes = Math.max(totalDurationMinutes, 5);

    if (rules.length === 0) {
      return {
        employee_id: employee.id,
        date: input.date,
        timezone,
        slot_interval_minutes: slotIntervalMinutes,
        required_duration_minutes: totalDurationMinutes,
        service_ids: serviceIds,
        slots: [],
      };
    }

    const workIntervals = rules.map((rule) => ({
      start: zonedDateTimeToUtc(
        input.date,
        this.normalizeLocalTime(rule.start_time_local),
        timezone,
      ),
      end: zonedDateTimeToUtc(input.date, this.normalizeLocalTime(rule.end_time_local), timezone),
    }));

    const breakIntervals = breaks.map((brk) => ({
      start: zonedDateTimeToUtc(
        input.date,
        this.normalizeLocalTime(brk.start_time_local),
        timezone,
      ),
      end: zonedDateTimeToUtc(input.date, this.normalizeLocalTime(brk.end_time_local), timezone),
    }));

    const dayRange = getUtcRangeForLocalDate(input.date, timezone);

    const [timeOff, activeBookings] = await Promise.all([
      this.employeeTimeOffRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: employee.id,
          is_active: true,
          start_at_utc: LessThan(dayRange.end),
          end_at_utc: MoreThan(dayRange.start),
        },
      }),
      this.bookingsRepository.find({
        where: {
          tenant_id: input.tenantId,
          employee_id: employee.id,
          status: In([...BOOKING_BLOCKING_STATUSES]),
          busy_start_at_utc: LessThan(dayRange.end),
          busy_end_at_utc: MoreThan(dayRange.start),
        },
        relations: {
          items: true,
        },
      }),
    ]);

    const bookingCapacitySource = input.excludeBookingId
      ? activeBookings.filter((booking) => booking.id !== input.excludeBookingId)
      : activeBookings;
    const selectedServiceId = selectedService.id;
    const sameServiceBookings = bookingCapacitySource.filter((booking) =>
      this.bookingIncludesService(booking, selectedServiceId),
    );
    const incompatibleBookings = bookingCapacitySource.filter(
      (booking) => !this.bookingIncludesService(booking, selectedServiceId),
    );
    const busyIntervals = [
      ...breakIntervals,
      ...timeOff.map((item) => ({
        start: item.start_at_utc,
        end: item.end_at_utc,
      })),
      ...incompatibleBookings.map((item) => ({
        start: item.busy_start_at_utc ?? item.start_at_utc,
        end: item.busy_end_at_utc ?? item.end_at_utc,
      })),
    ];

    const freeIntervals = subtractIntervals(
      intersectOpeningHours(workIntervals, location),
      busyIntervals,
    );
    const rawOccupiedSlots = generateSlots(
      freeIntervals,
      slotIntervalMinutes,
      occupiedDurationMinutes,
    );
    const rawSlots = rawOccupiedSlots.map((slot) => ({
      start_at_utc: new Date(slot.start_at_utc.getTime() + bufferBeforeMinutes * 60 * 1000),
      end_at_utc: new Date(slot.end_at_utc.getTime() - bufferAfterMinutes * 60 * 1000),
    }));

    const minNoticeMinutes = selectedServices.reduce(
      (maxNotice, service) => Math.max(maxNotice, service.min_notice_minutes),
      0,
    );
    const maxBookingWindowDays = selectedServices.reduce(
      (minWindow, service) => Math.min(minWindow, service.booking_window_days),
      365,
    );

    const now = new Date();
    const earliestAllowed = new Date(now.getTime() + minNoticeMinutes * 60 * 1000);
    const latestAllowed = new Date(now.getTime() + maxBookingWindowDays * 24 * 60 * 60 * 1000);

    const slotCapacity = this.getServiceSlotCapacity(selectedService);
    const slots = rawSlots
      .filter(
        (slot) =>
          slot.start_at_utc.getTime() >= earliestAllowed.getTime() &&
          slot.start_at_utc.getTime() <= latestAllowed.getTime(),
      )
      .map((slot) => {
        const occupiedCapacity = sameServiceBookings
          .filter(
            (booking) =>
              booking.start_at_utc.getTime() === slot.start_at_utc.getTime() &&
              booking.end_at_utc.getTime() === slot.end_at_utc.getTime(),
          )
          .reduce((sum, booking) => sum + (booking.party_size ?? 1), 0);
        return {
          ...slot,
          slot_capacity: slotCapacity,
          occupied_capacity: occupiedCapacity,
          available_capacity: Math.max(slotCapacity - occupiedCapacity, 0),
          requested_party_size: partySize,
        };
      })
      .filter((slot) =>
        this.hasAnyRemainingCapacityForSlot({
          bookings: sameServiceBookings,
          serviceId: selectedServiceId,
          maxCapacity: slotCapacity,
          startAt: new Date(slot.start_at_utc.getTime() - bufferBeforeMinutes * 60 * 1000),
          endAt: new Date(slot.end_at_utc.getTime() + bufferAfterMinutes * 60 * 1000),
          sessionStartAt: slot.start_at_utc,
          sessionEndAt: slot.end_at_utc,
        }),
      );

    return {
      employee_id: employee.id,
      date: input.date,
      timezone,
      slot_interval_minutes: slotIntervalMinutes,
      required_duration_minutes: totalDurationMinutes,
      service_ids: serviceIds,
      slots,
    };
  }

  private async getAvailabilityByTenantId(
    tenantId: string,
    query: AvailabilityQueryDto,
  ): Promise<{
    employee_id: string;
    date: string;
    timezone: string;
    slot_interval_minutes: number;
    required_duration_minutes: number;
    service_ids: string[];
    slots: Array<{
      start_at_utc: string;
      end_at_utc: string;
      slot_capacity: number;
      occupied_capacity: number;
      available_capacity: number;
      requested_party_size: number;
    }>;
  }> {
    const availability = await this.computeAvailability({
      tenantId,
      locationId: query.location_id,
      employeeId: query.employee_id,
      serviceIds: query.service_ids,
      date: query.date,
      timezone: query.timezone,
      partySize: query.party_size,
    });

    return {
      employee_id: availability.employee_id,
      date: availability.date,
      timezone: availability.timezone,
      slot_interval_minutes: availability.slot_interval_minutes,
      required_duration_minutes: availability.required_duration_minutes,
      service_ids: availability.service_ids,
      slots: availability.slots.map((slot) => ({
        start_at_utc: slot.start_at_utc.toISOString(),
        end_at_utc: slot.end_at_utc.toISOString(),
        slot_capacity: slot.slot_capacity,
        occupied_capacity: slot.occupied_capacity,
        available_capacity: slot.available_capacity,
        requested_party_size: slot.requested_party_size,
      })),
    };
  }

  private async findEligibleEmployeesByTenantId(
    tenantId: string,
    serviceIdsInput: string[],
    locationId?: string,
  ): Promise<Employee[]> {
    const serviceIds = this.uniqueIds(serviceIdsInput);

    await this.resolveActiveServices(tenantId, serviceIds);

    const rawEligible = await this.employeesRepository
      .createQueryBuilder('employee')
      .innerJoin(
        'employee.services',
        'service',
        'service.id IN (:...serviceIds) AND service.is_active = true',
        { serviceIds },
      )
      .where('employee.tenant_id = :tenantId', { tenantId })
      .andWhere('employee.is_active = true')
      .select('employee.id', 'id')
      .groupBy('employee.id')
      .having('COUNT(DISTINCT service.id) = :serviceCount', {
        serviceCount: serviceIds.length,
      })
      .getRawMany<{ id: string }>();

    if (locationId) {
      const assigned = await this.dataSource.query<{ employee_id: string }[]>(
        'SELECT employee_id FROM employee_locations WHERE location_id = $1 AND is_active = true AND employee_id = ANY($2::uuid[])',
        [locationId, rawEligible.map((row) => row.id)],
      );
      const assignedIds = new Set(assigned.map((row) => row.employee_id));
      rawEligible.splice(
        0,
        rawEligible.length,
        ...rawEligible.filter((row) => assignedIds.has(row.id)),
      );
    }

    const eligibleIds = rawEligible.map((row) => row.id);
    if (eligibleIds.length === 0) return [];

    return this.employeesRepository.find({
      where: {
        tenant_id: tenantId,
        id: In(eligibleIds),
      },
      order: {
        name: 'ASC',
      },
    });
  }

  private normalizePartySize(value?: number): number {
    const partySize = value ?? 1;
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 100) {
      throw new BadRequestException('El número de personas debe estar entre 1 y 100');
    }
    return partySize;
  }

  private getServiceMaxCapacity(service: Service): number {
    return service.max_party_size ?? service.max_capacity ?? 1;
  }

  private getServiceSlotCapacity(service: Service): number {
    return service.slot_capacity ?? service.capacity ?? this.getServiceMaxCapacity(service);
  }

  private assertPartySizeAllowed(service: Service, partySize: number): void {
    const maxCapacity = this.getServiceMaxCapacity(service);

    if (partySize > maxCapacity) {
      throw new BadRequestException(
        `Este servicio permite reservas de hasta ${maxCapacity} persona(s).`,
      );
    }
  }

  private bookingIncludesService(booking: Booking, serviceId: string): boolean {
    return booking.items?.some((item) => item.service_id === serviceId) ?? false;
  }

  private intervalsOverlap(left: Interval, right: Interval): boolean {
    return left.start.getTime() < right.end.getTime() && left.end.getTime() > right.start.getTime();
  }

  private hasAnyRemainingCapacityForSlot(input: {
    bookings: Booking[];
    serviceId: string;
    maxCapacity: number;
    startAt: Date;
    endAt: Date;
    sessionStartAt: Date;
    sessionEndAt: Date;
  }): boolean {
    let usedCapacity = 0;

    for (const booking of input.bookings) {
      if (
        !this.intervalsOverlap(
          {
            start: booking.busy_start_at_utc ?? booking.start_at_utc,
            end: booking.busy_end_at_utc ?? booking.end_at_utc,
          },
          { start: input.startAt, end: input.endAt },
        )
      ) {
        continue;
      }

      const sameService = this.bookingIncludesService(booking, input.serviceId);
      const sameSession =
        booking.start_at_utc.getTime() === input.sessionStartAt.getTime() &&
        booking.end_at_utc.getTime() === input.sessionEndAt.getTime();

      if (!sameService || !sameSession) {
        return false;
      }

      usedCapacity += booking.party_size ?? 1;
      if (usedCapacity >= input.maxCapacity) {
        return false;
      }
    }

    return true;
  }

  private hasCapacityForRequestedSlot(input: {
    bookings: Booking[];
    serviceId: string;
    partySize: number;
    maxCapacity: number;
    startAt: Date;
    endAt: Date;
    sessionStartAt: Date;
    sessionEndAt: Date;
    allowOverlap?: boolean;
  }): boolean {
    let usedCapacity = 0;

    for (const booking of input.bookings) {
      if (
        !this.intervalsOverlap(
          {
            start: booking.busy_start_at_utc ?? booking.start_at_utc,
            end: booking.busy_end_at_utc ?? booking.end_at_utc,
          },
          { start: input.startAt, end: input.endAt },
        )
      ) {
        continue;
      }

      const sameService = this.bookingIncludesService(booking, input.serviceId);
      const sameSession =
        booking.start_at_utc.getTime() === input.sessionStartAt.getTime() &&
        booking.end_at_utc.getTime() === input.sessionEndAt.getTime();

      if (!sameService || !sameSession) {
        if (input.allowOverlap) continue;
        return false;
      }

      usedCapacity += booking.party_size ?? 1;
      if (usedCapacity + input.partySize > input.maxCapacity) {
        return false;
      }
    }

    return true;
  }

  private requireTenantId(currentUser: CurrentJwtUser): string {
    if (!currentUser.tenant_id) {
      throw new BadRequestException('El contexto del negocio es obligatorio.');
    }
    return currentUser.tenant_id;
  }

  private async requireOperationalLocation(
    tenantId: string,
    locationId: string,
    publicOnly = false,
  ) {
    const location = await this.dataSource.getRepository(Location).findOneBy({
      id: locationId,
      tenant_id: tenantId,
      is_active: true,
      ...(publicOnly ? { is_public: true } : {}),
    });
    if (!location) throw new NotFoundException('La sucursal no está disponible.');
    return location;
  }

  private withBookingContract(service: Service, contract?: BookingItem): Service {
    if (!contract) return service;
    return {
      ...service,
      duration_minutes: contract.duration_minutes_snapshot,
      buffer_before_minutes: contract.buffer_before_minutes_snapshot,
      buffer_after_minutes: contract.buffer_after_minutes_snapshot,
    };
  }

  private generateBookingManagementToken(referenceEndAt: Date): {
    token: string;
    hash: string;
    expiresAt: Date;
  } {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Math.max(referenceEndAt.getTime(), Date.now()) + 30 * 24 * 60 * 60 * 1000,
    );

    return {
      token,
      hash: this.hashBookingManagementToken(token),
      expiresAt,
    };
  }

  private hashBookingManagementToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async findBookingByManagementToken(token: string): Promise<Booking> {
    const normalizedToken = token.trim();
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(normalizedToken)) {
      throw new NotFoundException('El enlace de gestión no es válido o expiró.');
    }

    const booking = await this.bookingsRepository.findOne({
      where: {
        management_token_hash: this.hashBookingManagementToken(normalizedToken),
      },
      relations: {
        employee: true,
        items: true,
      },
    });

    if (
      !booking ||
      !booking.management_token_expires_at ||
      booking.management_token_expires_at.getTime() <= Date.now()
    ) {
      throw new NotFoundException('El enlace de gestión no es válido o expiró.');
    }

    const tenant = await this.tenantsRepository.findOneBy({
      id: booking.tenant_id,
      is_active: true,
    });
    if (!tenant)
      throw new NotFoundException('El negocio no está disponible para gestionar esta cita.');
    return booking;
  }

  private async findOneByTenantId(id: string, tenantId: string): Promise<Booking> {
    const booking = await this.bookingsRepository.findOne({
      where: {
        id,
        tenant_id: tenantId,
      },
      relations: {
        employee: true,
        items: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('No se encontró la cita');
    }

    return booking;
  }

  private async findActiveTenantBySlug(tenantSlug: string): Promise<Tenant> {
    const normalizedSlug = tenantSlug.trim().toLowerCase();
    if (!normalizedSlug) {
      throw new BadRequestException('El slug del negocio es obligatorio');
    }

    const tenant = await this.tenantsRepository.findOne({
      where: { slug: normalizedSlug },
    });

    if (!tenant || !tenant.is_active) {
      throw new NotFoundException('No se encontró el negocio');
    }

    if (tenant.setup_required && !tenant.setup_completed_at)
      throw new ForbiddenException(
        'Este negocio está preparando su agenda. Las reservas aún no están disponibles.',
      );
    await this.billingService?.assertPublicBookingAccess(tenant.id);

    return tenant;
  }

  private async findTenantEmployee(
    employeeId: string,
    tenantId: string,
    withServices = false,
  ): Promise<Employee> {
    const employee = await this.employeesRepository.findOne({
      where: {
        id: employeeId,
        tenant_id: tenantId,
      },
      relations: withServices ? { services: true } : undefined,
    });

    if (!employee) {
      throw new NotFoundException('No se encontró el profesional');
    }

    return employee;
  }

  private async resolveActiveServices(tenantId: string, serviceIds: string[]): Promise<Service[]> {
    const uniqueServiceIds = this.uniqueIds(serviceIds);
    if (uniqueServiceIds.length === 0) {
      throw new BadRequestException('Debes seleccionar al menos un servicio');
    }

    const services = await this.servicesRepository.find({
      where: {
        tenant_id: tenantId,
        id: In(uniqueServiceIds),
        is_active: true,
      },
      relations: { employees: false },
    });

    if (services.length !== uniqueServiceIds.length) {
      throw new BadRequestException(
        'Alguno de los servicios seleccionados no existe, está inactivo o no pertenece a este negocio.',
      );
    }

    const map = new Map(services.map((service) => [service.id, service]));
    return uniqueServiceIds.map((id) => map.get(id)!);
  }

  private assertEmployeeOffersAllServices(
    employee: Employee & { services?: Service[] },
    serviceIds: string[],
  ): void {
    const offeredIds = new Set((employee.services ?? []).map((service) => service.id));
    const missing = serviceIds.filter((serviceId) => !offeredIds.has(serviceId));

    if (missing.length > 0) {
      throw new BadRequestException(
        'El profesional seleccionado no ofrece todos los servicios solicitados.',
      );
    }
  }

  private assertValidTimezone(timezone: string): void {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    } catch {
      throw new BadRequestException('Zona horaria del horario inválida');
    }
  }

  private ensureBreaksInsideWorkingHours(
    workingHours: Array<{
      day_of_week: number;
      start_time_local: string;
      end_time_local: string;
    }>,
    breaks: Array<{
      day_of_week: number;
      start_time_local: string;
      end_time_local: string;
    }>,
  ): void {
    for (const pause of breaks) {
      const breakStart = parseTimeToMinutes(pause.start_time_local);
      const breakEnd = parseTimeToMinutes(pause.end_time_local);

      const insideWorkBlock = workingHours.some((work) => {
        if (work.day_of_week !== pause.day_of_week) return false;
        const workStart = parseTimeToMinutes(work.start_time_local);
        const workEnd = parseTimeToMinutes(work.end_time_local);
        return breakStart >= workStart && breakEnd <= workEnd;
      });

      if (!insideWorkBlock) {
        throw new BadRequestException(
          'Cada descanso debe estar completamente dentro de un bloque de horario laboral.',
        );
      }
    }
  }

  private normalizePage(value?: number): number {
    if (!value || Number.isNaN(value)) return 1;
    return Math.max(1, Math.floor(value));
  }

  private normalizeLimit(value?: number): number {
    if (!value || Number.isNaN(value)) return 25;
    return Math.min(100, Math.max(10, Math.floor(value)));
  }

  private uniqueIds(ids: string[]): string[] {
    return Array.from(new Set(ids));
  }

  private getTotalDurationMinutes(services: Service[]): number {
    return services.reduce((total, service) => total + service.duration_minutes, 0);
  }

  private getTotalBufferBeforeMinutes(services: Service[]): number {
    return services.reduce((total, service) => total + service.buffer_before_minutes, 0);
  }

  private getTotalBufferAfterMinutes(services: Service[]): number {
    return services.reduce((total, service) => total + service.buffer_after_minutes, 0);
  }

  private normalizeLocalTime(value: string): string {
    return value.trim().slice(0, 5);
  }

  private isCancellationStatus(status: string): status is 'CANCELLED' | 'NO_SHOW' {
    return (BOOKING_CANCELLATION_STATUSES as readonly string[]).includes(status);
  }

  private isBlockingStatus(status: string): status is BookingStatus {
    return (BOOKING_BLOCKING_STATUSES as readonly string[]).includes(status);
  }

  private formatBookingStatusLabel(status: string): string {
    switch (status) {
      case 'PENDING':
        return 'pendiente';
      case 'CONFIRMED':
        return 'confirmada';
      case 'IN_PROGRESS':
        return 'en curso';
      case 'COMPLETED':
        return 'completada';
      case 'CANCELLED':
        return 'cancelada';
      case 'NO_SHOW':
        return 'no asistida';
      default:
        return status;
    }
  }

  private toPublicBookingEmployee(
    employee: Employee,
    workingDays?: number[],
  ): PublicBookingEmployee {
    return {
      id: employee.id,
      name: employee.name,
      avatar_url: employee.avatar_url ?? null,
      working_days: [...new Set(workingDays ?? [])].sort((a, b) => a - b),
    };
  }

  private async buildPublicEmployeeWorkingDaysMap(
    tenantId: string,
    employeeIds: string[],
    locationId?: string,
  ): Promise<Map<string, number[]>> {
    const uniqueEmployeeIds = this.uniqueIds(employeeIds);
    const result = new Map<string, number[]>();

    if (uniqueEmployeeIds.length === 0) {
      return result;
    }

    const rules = await this.scheduleRulesRepository.find({
      where: {
        tenant_id: tenantId,
        employee_id: In(uniqueEmployeeIds),
        ...(locationId ? { location_id: locationId } : {}),
        is_active: true,
      },
      select: {
        employee_id: true,
        day_of_week: true,
      },
      order: {
        employee_id: 'ASC',
        day_of_week: 'ASC',
      },
    });

    for (const employeeId of uniqueEmployeeIds) {
      result.set(employeeId, []);
    }

    for (const rule of rules) {
      const existingDays = result.get(rule.employee_id) ?? [];
      if (!existingDays.includes(rule.day_of_week)) {
        existingDays.push(rule.day_of_week);
        result.set(rule.employee_id, existingDays);
      }
    }

    return result;
  }

  private toPublicBookingConfirmation(booking: Booking): PublicBookingConfirmation {
    return {
      id: booking.id,
      status: booking.status,
      start_at_utc: booking.start_at_utc.toISOString(),
      end_at_utc: booking.end_at_utc.toISOString(),
      total_duration_minutes: booking.total_duration_minutes,
      party_size: booking.party_size,
      total_price: Number(booking.total_price).toFixed(2),
      currency: booking.currency,
      payment_snapshot: booking.payment_snapshot ?? null,
      customer_name: booking.customer_name,
      employee: booking.employee ? this.toPublicBookingEmployee(booking.employee) : null,
      items: booking.items.map((item) => ({
        id: item.id,
        service_id: item.service_id,
        service_name_snapshot: item.service_name_snapshot,
        duration_minutes_snapshot: item.duration_minutes_snapshot,
        price_snapshot: Number(item.price_snapshot).toFixed(2),
        pricing_model_snapshot: item.pricing_model_snapshot,
        unit_price_snapshot: normalizeMoney(item.unit_price_snapshot),
        quantity_snapshot: item.quantity_snapshot,
        line_total_snapshot: normalizeMoney(item.line_total_snapshot),
        currency_snapshot: item.currency_snapshot,
        instructions_snapshot: item.instructions_snapshot,
        sort_order: item.sort_order,
      })),
    };
  }

  private toPublicBookingManagement(booking: Booking): PublicBookingManagement {
    const canEditDetails = BOOKING_BLOCKING_STATUSES.includes(
      booking.status as (typeof BOOKING_BLOCKING_STATUSES)[number],
    );
    return {
      ...this.toPublicBookingConfirmation(booking),
      can_reschedule: ['PENDING', 'CONFIRMED'].includes(booking.status),
      can_edit_details: canEditDetails,
      customer_email: booking.customer_email,
      customer_phone_country_iso2: booking.customer_phone_country_iso2,
      customer_phone_national_number: booking.customer_phone_national_number,
      notes: booking.notes,
    };
  }
}
