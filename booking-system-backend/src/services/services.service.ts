import { PaymentMethod } from '../payment-methods/payment-method.entity';
import { normalizePricing, paymentChoices } from '../payment-methods/payment-rules';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, In, Repository } from 'typeorm';

import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { AuditService } from '../audit/audit.service';
import { lockTenantOperations, assertNoFutureBookings } from '../common/operational-rules';
import { Service } from './entity/service.entity';
import { ToggleServiceStatusDto } from './dto/toggle-service.dto';
import { Employee } from '../employees/entities/employee.entity';
import { PaginatedResponse, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { normalizeCurrency, normalizeMoney } from '../common/money/money.util';
import { BillingService } from '../billing/billing.service';
import { S3StorageService } from '../tenant-settings/services/s3-storage.service';
import { randomUUID } from 'crypto';
import { Location } from '../locations/entities/location.entity';

type CurrentJwtUser = {
  sub: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN';
  tenant_id: string | null;
};

type CapacityConfig = {
  minPartySize: number;
  maxPartySize: number;
  slotCapacity: number;
};

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(Service)
    private readonly servicesRepository: Repository<Service>,
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly billingService: BillingService,
    private readonly storage: S3StorageService,
  ) {}

  async create(dto: CreateServiceDto, currentUser: CurrentJwtUser): Promise<Service> {
    if (!currentUser.tenant_id) {
      throw new BadRequestException('El contexto del negocio es obligatorio.');
    }
    if (dto.is_active !== false)
      await this.billingService.assertWithinLimit(currentUser.tenant_id, 'active_services');

    const normalizedName = dto.name.trim();

    const existing = await this.servicesRepository.findOne({
      where: {
        tenant_id: currentUser.tenant_id,
        name: normalizedName,
      },
    });

    if (existing) {
      throw new ConflictException('Ya existe un servicio con ese nombre.');
    }

    const employees = await this.resolveTenantEmployees(dto.employee_ids, currentUser.tenant_id);
    const locationIds = await this.resolveTenantLocations(dto.location_ids, currentUser.tenant_id);
    const capacity = this.resolveCapacityConfig(dto);

    const service = this.servicesRepository.create({
      tenant_id: currentUser.tenant_id,
      name: normalizedName,
      description: dto.description?.trim() ?? null,
      instructions: dto.instructions?.trim() ?? null,
      image_url: dto.image_url?.trim() ?? null,
      icon_name: dto.icon_name?.trim() ?? null,
      duration_minutes: dto.duration_minutes,
      buffer_before_minutes: dto.buffer_before_minutes ?? 0,
      buffer_after_minutes: dto.buffer_after_minutes ?? 0,
      capacity: capacity.slotCapacity,
      min_capacity: capacity.minPartySize,
      max_capacity: capacity.maxPartySize,
      min_party_size: capacity.minPartySize,
      max_party_size: capacity.maxPartySize,
      slot_capacity: capacity.slotCapacity,
      pricing_model: dto.pricing_model ?? 'FLAT',
      price: normalizeMoney(dto.price),
      currency: normalizeCurrency(dto.currency ?? 'USD'),
      is_active: dto.is_active ?? true,
      sort_order: dto.sort_order ?? 0,
      requires_confirmation: dto.requires_confirmation ?? false,
      min_notice_minutes: dto.min_notice_minutes ?? 0,
      booking_window_days: dto.booking_window_days ?? 60,
      employees,
    });

    const saved = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, currentUser.tenant_id!);
      if (service.is_active)
        await this.billingService.assertWithinLimit(currentUser.tenant_id!, 'active_services');
      if (dto.payment_prices !== undefined || dto.payment_rates !== undefined)
        Object.assign(
          service,
          normalizePricing(
            dto.payment_prices,
            dto.payment_rates,
            await manager.find(PaymentMethod, { where: { tenant_id: currentUser.tenant_id! } }),
          ),
        );
      const created = await manager.getRepository(Service).save(service);
      await this.replaceServiceLocations(manager, created.id, locationIds);
      await this.auditService.log(
        {
          actor_user_id: currentUser.sub,
          tenant_id: currentUser.tenant_id,
          action: 'SERVICE_CREATED',
          entity: 'service',
          entity_id: created.id,
          metadata: {
            name: created.name,
            duration_minutes: created.duration_minutes,
            price: created.price,
            currency: created.currency,
            employee_ids: created.employees.map((employee) => employee.id),
            location_ids: locationIds,
          },
        },
        manager,
      );
      return created;
    });

    return this.findOne(saved.id, currentUser);
  }

  async findAll(
    currentUser: CurrentJwtUser,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<Service>> {
    if (!currentUser.tenant_id) {
      throw new BadRequestException('El contexto del negocio es obligatorio.');
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const search = query.q?.trim();
    const [data, total] = await this.servicesRepository.findAndCount({
      where: {
        tenant_id: currentUser.tenant_id,
        ...(search ? { name: ILike(`%${search}%`) } : {}),
      },
      relations: { employees: true },
      order: {
        sort_order: 'ASC',
        created_at: 'DESC',
      },
      skip: (page - 1) * limit,
      take: limit,
    });

    await this.hydrateLocationIds(data);
    const methods = await this.dataSource
      .getRepository(PaymentMethod)
      .findBy({ tenant_id: currentUser.tenant_id });
    for (const service of data) service.payment_choices = paymentChoices(service, methods);
    return {
      data,
      pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, currentUser: CurrentJwtUser): Promise<Service> {
    if (!currentUser.tenant_id) {
      throw new BadRequestException('El contexto del negocio es obligatorio.');
    }

    const service = await this.servicesRepository.findOne({
      where: {
        id,
        tenant_id: currentUser.tenant_id,
      },
      relations: { employees: true },
    });

    if (!service) {
      throw new NotFoundException('No se encontró el servicio.');
    }

    await this.hydrateLocationIds([service]);
    service.payment_choices = paymentChoices(
      service,
      await this.dataSource
        .getRepository(PaymentMethod)
        .findBy({ tenant_id: currentUser.tenant_id }),
    );
    return service;
  }

  async uploadImage(
    id: string,
    file: { buffer: Buffer; mimetype: string; originalname?: string },
    currentUser: CurrentJwtUser,
  ): Promise<Service> {
    const service = await this.findOne(id, currentUser);
    if (!file?.buffer?.length) throw new BadRequestException('Debes seleccionar una imagen.');
    const extension =
      file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const key = `tenants/${service.tenant_id}/services/${service.id}/${randomUUID()}.${extension}`;
    const previousKey = service.image_key;
    const url = await this.storage.uploadObject({
      key,
      body: file.buffer,
      contentType: file.mimetype,
    });
    try {
      service.image_key = key;
      service.image_url = url;
      const saved = await this.servicesRepository.save(service);
      if (previousKey && previousKey !== key)
        await this.storage.deleteObject(previousKey).catch(() => undefined);
      await this.auditService.log({
        actor_user_id: currentUser.sub,
        tenant_id: service.tenant_id,
        action: 'SERVICE_IMAGE_UPLOADED',
        entity: 'service',
        entity_id: service.id,
        metadata: { image_key: key },
      });
      return saved;
    } catch (error) {
      await this.storage.deleteObject(key).catch(() => undefined);
      throw error;
    }
  }

  async update(id: string, dto: UpdateServiceDto, currentUser: CurrentJwtUser): Promise<Service> {
    if (!currentUser.tenant_id) {
      throw new BadRequestException('El contexto del negocio es obligatorio.');
    }

    const currentService = await this.findOne(id, currentUser);
    if (dto.is_active === true && !currentService.is_active) {
      await this.billingService.assertWithinLimit(currentUser.tenant_id, 'active_services');
    }

    await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, currentUser.tenant_id!);
      const service = await manager
        .getRepository(Service)
        .createQueryBuilder('service')
        .setLock('pessimistic_write')
        .where('service.id = :id', { id })
        .andWhere('service.tenant_id = :tenantId', {
          tenantId: currentUser.tenant_id!,
        })
        .getOne();
      if (!service) throw new NotFoundException('No se encontró el servicio.');
      if (dto.is_active === true && !service.is_active)
        await this.billingService.assertWithinLimit(currentUser.tenant_id!, 'active_services');
      if (dto.is_active === false)
        await assertNoFutureBookings(manager, currentUser.tenant_id!, { serviceId: id });

      if (dto.name !== undefined) {
        const normalizedName = dto.name.trim();
        const duplicate = await manager.getRepository(Service).findOne({
          where: { tenant_id: currentUser.tenant_id!, name: normalizedName },
        });
        if (duplicate && duplicate.id !== service.id) {
          throw new ConflictException('Ya existe un servicio con ese nombre.');
        }
        service.name = normalizedName;
      }
      if (dto.description !== undefined) service.description = dto.description?.trim() || null;
      if (dto.instructions !== undefined) service.instructions = dto.instructions?.trim() || null;
      if (dto.image_url !== undefined) service.image_url = dto.image_url?.trim() || null;
      if (dto.icon_name !== undefined) service.icon_name = dto.icon_name?.trim() || null;
      if (dto.duration_minutes !== undefined) service.duration_minutes = dto.duration_minutes;
      if (dto.buffer_before_minutes !== undefined)
        service.buffer_before_minutes = dto.buffer_before_minutes;
      if (dto.buffer_after_minutes !== undefined)
        service.buffer_after_minutes = dto.buffer_after_minutes;

      if (
        dto.capacity !== undefined ||
        dto.min_capacity !== undefined ||
        dto.max_capacity !== undefined ||
        dto.min_party_size !== undefined ||
        dto.max_party_size !== undefined ||
        dto.slot_capacity !== undefined
      ) {
        const capacity = this.resolveCapacityConfig(dto, service);
        await this.assertFutureCapacityCompatible(manager, service, capacity);
        service.capacity = capacity.slotCapacity;
        service.min_capacity = capacity.minPartySize;
        service.max_capacity = capacity.maxPartySize;
        service.min_party_size = capacity.minPartySize;
        service.max_party_size = capacity.maxPartySize;
        service.slot_capacity = capacity.slotCapacity;
      }

      if (dto.price !== undefined) service.price = normalizeMoney(dto.price);
      if (dto.currency !== undefined) service.currency = normalizeCurrency(dto.currency);
      if (dto.payment_prices !== undefined || dto.payment_rates !== undefined)
        Object.assign(
          service,
          normalizePricing(
            dto.payment_prices ?? service.payment_prices,
            dto.payment_rates ?? service.payment_rates,
            await manager.find(PaymentMethod, { where: { tenant_id: currentUser.tenant_id! } }),
          ),
        );
      else if (service.payment_prices && (dto.price !== undefined || dto.currency !== undefined)) {
        const first = service.payment_prices[0];
        if (service.currency !== first.currency)
          throw new BadRequestException(
            'Actualiza las monedas y tarifas desde la configuración de cobro.',
          );
        first.price = service.price;
      }
      if (dto.pricing_model !== undefined) service.pricing_model = dto.pricing_model;
      if (dto.is_active !== undefined) service.is_active = dto.is_active;
      if (dto.sort_order !== undefined) service.sort_order = dto.sort_order;
      if (dto.requires_confirmation !== undefined)
        service.requires_confirmation = dto.requires_confirmation;
      if (dto.min_notice_minutes !== undefined) service.min_notice_minutes = dto.min_notice_minutes;
      if (dto.booking_window_days !== undefined)
        service.booking_window_days = dto.booking_window_days;
      if (dto.employee_ids !== undefined || dto.location_ids !== undefined) {
        const [broken] = await manager.query<Array<{ exists: boolean }>>(
          `SELECT EXISTS (SELECT 1 FROM bookings b JOIN booking_items i ON i.booking_id=b.id
            WHERE b.tenant_id=$1::uuid AND i.service_id=$2::uuid AND b.status IN ('PENDING','CONFIRMED') AND b.end_at_utc>now()
            AND (($3::uuid[] IS NOT NULL AND NOT (b.employee_id=ANY($3::uuid[])))
              OR ($4::uuid[] IS NOT NULL AND NOT (b.location_id=ANY($4::uuid[]))))) AS exists`,
          [currentUser.tenant_id, id, dto.employee_ids ?? null, dto.location_ids ?? null],
        );
        if (broken?.exists)
          throw new ConflictException(
            'Gestiona las citas pendientes antes de retirar sus profesionales o sucursales del servicio.',
          );
      }
      if (dto.employee_ids !== undefined) {
        service.employees = await this.resolveTenantEmployees(
          dto.employee_ids,
          currentUser.tenant_id!,
          manager.getRepository(Employee),
        );
      }
      if (dto.location_ids !== undefined) {
        const locationIds = await this.resolveTenantLocations(
          dto.location_ids,
          currentUser.tenant_id!,
          manager.getRepository(Location),
        );
        await this.replaceServiceLocations(manager, service.id, locationIds);
      }
      const saved = await manager.getRepository(Service).save(service);
      await this.auditService.log(
        {
          actor_user_id: currentUser.sub,
          tenant_id: currentUser.tenant_id,
          action: 'SERVICE_UPDATED',
          entity: 'service',
          entity_id: id,
          metadata: {
            updated_fields: Object.keys(dto),
          },
        },
        manager,
      );
      return saved;
    });

    const hydrated = await this.findOne(id, currentUser);

    return hydrated;
  }

  async toggleStatus(
    id: string,
    dto: ToggleServiceStatusDto,
    currentUser: CurrentJwtUser,
  ): Promise<Service> {
    const service = await this.findOne(id, currentUser);

    if (dto.is_active && !service.is_active) {
      await this.billingService.assertWithinLimit(currentUser.tenant_id!, 'active_services');
    }

    const updated = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, currentUser.tenant_id!);
      if (dto.is_active && !service.is_active)
        await this.billingService.assertWithinLimit(currentUser.tenant_id!, 'active_services');
      if (!dto.is_active)
        await assertNoFutureBookings(manager, currentUser.tenant_id!, { serviceId: id });
      service.is_active = dto.is_active;
      const saved = await manager.getRepository(Service).save(service);
      await this.auditService.log(
        {
          actor_user_id: currentUser.sub,
          tenant_id: currentUser.tenant_id!,
          action: dto.is_active ? 'SERVICE_ENABLED' : 'SERVICE_DISABLED',
          entity: 'service',
          entity_id: saved.id,
          metadata: {
            is_active: saved.is_active,
            name: saved.name,
          },
        },
        manager,
      );
      return saved;
    });

    return updated;
  }

  private async resolveTenantEmployees(
    employeeIds: string[],
    tenantId: string,
    repository: Repository<Employee> = this.employeesRepository,
  ): Promise<Employee[]> {
    const uniqueIds = Array.from(new Set(employeeIds));

    if (uniqueIds.length === 0) {
      throw new BadRequestException('Debes asignar al menos un profesional.');
    }

    const employees = await repository.find({
      where: {
        tenant_id: tenantId,
        id: In(uniqueIds),
        is_active: true,
      },
    });

    if (employees.length !== uniqueIds.length) {
      throw new BadRequestException(
        'Alguno de los profesionales seleccionados no existe, está inactivo o no pertenece a este negocio.',
      );
    }

    return employees;
  }

  private async resolveTenantLocations(
    ids: string[],
    tenantId: string,
    repository: Repository<Location> = this.dataSource.getRepository(Location),
  ): Promise<string[]> {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) {
      throw new BadRequestException('Debes seleccionar al menos una sucursal.');
    }
    const locations = await repository.find({
      where: { id: In(uniqueIds), tenant_id: tenantId, is_active: true },
      select: { id: true },
    });
    if (locations.length !== uniqueIds.length) {
      throw new BadRequestException(
        'Alguna sucursal no existe, está inactiva o no pertenece a este negocio.',
      );
    }
    return uniqueIds;
  }

  private async replaceServiceLocations(
    manager: EntityManager,
    serviceId: string,
    locationIds: string[],
  ): Promise<void> {
    await manager.query('DELETE FROM service_locations WHERE service_id = $1::uuid', [serviceId]);
    await manager.query(
      `INSERT INTO service_locations (service_id, location_id, is_active, created_at)
       SELECT $1::uuid, location_id, true, now()
       FROM unnest($2::uuid[]) AS location_id`,
      [serviceId, locationIds],
    );
  }

  private async hydrateLocationIds(services: Service[]): Promise<void> {
    if (services.length === 0) return;
    const rows = await this.dataSource.query<Array<{ service_id: string; location_id: string }>>(
      `SELECT service_id::text, location_id::text
       FROM service_locations
       WHERE service_id = ANY($1::uuid[]) AND is_active = true`,
      [services.map((service) => service.id)],
    );
    const byService = new Map<string, string[]>();
    for (const row of rows) {
      byService.set(row.service_id, [...(byService.get(row.service_id) ?? []), row.location_id]);
    }
    for (const service of services) service.location_ids = byService.get(service.id) ?? [];
  }

  private resolveCapacityConfig(
    dto: Pick<
      CreateServiceDto,
      | 'capacity'
      | 'min_capacity'
      | 'max_capacity'
      | 'min_party_size'
      | 'max_party_size'
      | 'slot_capacity'
    >,
    existing?: Service,
  ): CapacityConfig {
    const minPartySize = 1;
    const maxPartySize =
      dto.max_party_size ??
      dto.max_capacity ??
      dto.min_party_size ??
      dto.min_capacity ??
      existing?.max_party_size ??
      existing?.max_capacity ??
      existing?.min_party_size ??
      existing?.min_capacity ??
      minPartySize;
    const slotCandidate =
      dto.slot_capacity ??
      dto.capacity ??
      existing?.slot_capacity ??
      existing?.capacity ??
      maxPartySize;
    const slotCapacity =
      dto.slot_capacity !== undefined ? slotCandidate : Math.max(slotCandidate, maxPartySize);

    if (maxPartySize < minPartySize || slotCapacity < maxPartySize) {
      throw new BadRequestException(
        'La capacidad por reserva debe ser positiva y no puede superar la capacidad total del horario.',
      );
    }

    return {
      minPartySize,
      maxPartySize,
      slotCapacity,
    };
  }

  private async assertFutureCapacityCompatible(
    manager: EntityManager,
    service: Service,
    capacity: CapacityConfig,
  ): Promise<void> {
    const rows = await manager.query<Array<{ occupied_capacity: string; largest_party: string }>>(
      `SELECT COALESCE(MAX(session.occupied_capacity), 0)::text AS occupied_capacity,
              COALESCE(MAX(session.largest_party), 0)::text AS largest_party
       FROM (
         SELECT SUM(booking.party_size) AS occupied_capacity,
                MAX(booking.party_size) AS largest_party
         FROM bookings booking
         INNER JOIN booking_items item ON item.booking_id = booking.id
         WHERE booking.tenant_id = $1
           AND item.service_id = $2
           AND booking.status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS')
           AND booking.start_at_utc >= NOW()
         GROUP BY booking.employee_id, booking.start_at_utc, booking.end_at_utc
       ) session`,
      [service.tenant_id, service.id],
    );
    const occupied = Number(rows[0]?.occupied_capacity ?? 0);
    const largestParty = Number(rows[0]?.largest_party ?? 0);
    if (occupied > capacity.slotCapacity || largestParty > capacity.maxPartySize) {
      throw new ConflictException(
        `Existen reservas futuras: slot_capacity debe ser al menos ${occupied} y max_party_size al menos ${largestParty}.`,
      );
    }
  }
}
