import { Service } from '../services/entity/service.entity';
import { PaymentMethod } from '../payment-methods/payment-method.entity';
import { paymentChoices } from '../payment-methods/payment-rules';
import { AccountAccessService } from '../auth/account-access.service';
import { lockTenantOperations } from '../common/operational-rules';
import { User } from '../users/entities/user.entity';
import { Employee } from '../employees/entities/employee.entity';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Tenant } from './entities/tenant.entity';
import { DataSource, ILike, Repository } from 'typeorm';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { AuditService } from '../audit/audit.service';
import { TenantSetting } from '../tenant-settings/entities/tenant-setting.entity';
import { PaginatedResponse, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { BillingAccount } from '../billing/entities/billing-account.entity';
import { BillingPlan } from '../billing/entities/plan.entity';
import { BillingSubscription } from '../billing/entities/subscription.entity';
import { BillingPlanPrice } from '../billing/entities/plan-price.entity';
import { BillingEvent } from '../billing/entities/billing-event.entity';
import type { TenantOperationalSummary } from './tenant-business.types';
import {
  effectiveSubscriptionStatus,
  hasCommercialCoverage,
  consumptionWindow,
} from '../billing/billing-policy';

type CurrentJwtUser = {
  sub: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN';
  tenant_id: string | null;
};

@Injectable()
export class TenantService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    @InjectRepository(TenantSetting)
    private readonly tenantSettingsRepository: Repository<TenantSetting>,
    @InjectRepository(BillingAccount)
    private readonly billingAccountsRepository: Repository<BillingAccount>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly accountAccess: AccountAccessService,
  ) {}

  async create(dto: CreateTenantDto, currentUser: CurrentJwtUser): Promise<Tenant> {
    const normalizedSlug = dto.slug.trim().toLowerCase();
    const existingTenant = await this.findBySlug(normalizedSlug);
    if (existingTenant) {
      throw new ConflictException('Ya existe un negocio con ese slug.');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const tenant = await manager.getRepository(Tenant).save(
        manager.getRepository(Tenant).create({
          name: dto.name.trim(),
          slug: normalizedSlug,
          operating_model: dto.operating_model ?? 'TEAM',
        }),
      );

      let selectedPlan: BillingPlan | null = null;
      if (dto.initial_plan_id === undefined) {
        if (dto.start_with_trial !== false) {
          selectedPlan = await manager.getRepository(BillingPlan).findOneBy({ code: 'TRIAL_90' });
        }
      } else if (dto.initial_plan_id !== null) {
        selectedPlan = await manager.getRepository(BillingPlan).findOneBy({
          id: dto.initial_plan_id,
          is_active: true,
        });
      }
      if (dto.initial_plan_id !== null && dto.initial_plan_id !== undefined && !selectedPlan) {
        throw new BadRequestException('El plan inicial seleccionado no existe o está inactivo.');
      }
      if (dto.initial_plan_id === undefined && dto.start_with_trial !== false && !selectedPlan) {
        throw new ConflictException('El plan trial no está configurado.');
      }

      const isTrial = selectedPlan?.code === 'TRIAL_90';
      const isPaidPlan = Boolean(selectedPlan && !isTrial);
      if (isPaidPlan && !dto.initial_plan_interval) {
        throw new BadRequestException('Selecciona la periodicidad del plan inicial.');
      }
      if (isPaidPlan && !dto.initial_plan_reason?.trim()) {
        throw new BadRequestException('Indica el motivo de la asignación administrativa del plan.');
      }

      const billingAccount = await manager.getRepository(BillingAccount).save(
        manager.getRepository(BillingAccount).create({
          tenant_id: tenant.id,
          billing_email: null,
          legal_name: tenant.name,
          tax_id: null,
          country_code: 'VE',
          currency: 'USD',
          timezone: 'America/Caracas',
          status: isTrial ? 'TRIAL' : isPaidPlan ? 'ACTIVE' : 'NOT_CONFIGURED',
        }),
      );

      let selectedPrice: BillingPlanPrice | null = null;
      if (selectedPlan) {
        const periodStart = new Date();
        const periodEnd = new Date(periodStart);
        if (isTrial) {
          periodEnd.setUTCDate(periodEnd.getUTCDate() + selectedPlan.trial_days);
        } else {
          selectedPrice = await manager.getRepository(BillingPlanPrice).findOneBy({
            plan_id: selectedPlan.id,
            interval: dto.initial_plan_interval!,
            currency: 'USD',
            is_active: true,
          });
          if (!selectedPrice) {
            throw new BadRequestException(
              'El plan no tiene un precio activo para esa periodicidad.',
            );
          }
          if (dto.initial_plan_interval === 'YEAR') {
            periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1);
          } else {
            periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);
          }
        }

        const subscription = await manager.getRepository(BillingSubscription).save(
          manager.getRepository(BillingSubscription).create({
            billing_account_id: billingAccount.id,
            plan_id: selectedPlan.id,
            plan_price_id: selectedPrice?.id ?? null,
            status: isTrial ? 'TRIALING' : 'ACTIVE',
            current_period_start: periodStart,
            current_period_end: periodEnd,
            trial_end_at: isTrial ? periodEnd : null,
            grace_end_at: null,
            cancel_at_period_end: false,
            canceled_at: null,
            limits_snapshot: selectedPlan.limits,
            features_snapshot: selectedPlan.features,
            assignment_source: isTrial ? 'TRIAL' : 'ADMIN',
            assigned_by_user_id: currentUser.sub,
            assignment_reason: isTrial
              ? 'Trial asignado durante la creación del negocio'
              : dto.initial_plan_reason!.trim(),
          }),
        );
        await manager.getRepository(BillingEvent).save(
          manager.getRepository(BillingEvent).create({
            tenant_id: tenant.id,
            billing_account_id: billingAccount.id,
            subscription_id: subscription.id,
            invoice_id: null,
            actor_user_id: currentUser.sub,
            type: isTrial
              ? 'TRIAL_ASSIGNED_ON_TENANT_CREATION'
              : 'PLAN_ASSIGNED_ON_TENANT_CREATION',
            message: `${selectedPlan.name} asignado durante la creación del negocio.`,
            metadata: {
              plan_id: selectedPlan.id,
              plan_code: selectedPlan.code,
              interval: selectedPrice?.interval ?? null,
              amount_minor: selectedPrice?.amount_minor ?? 0,
            },
          }),
        );
      }
      let owner: User | null = null;
      if (dto.operating_model === 'SOLO_PROVIDER') {
        if (
          !selectedPlan ||
          selectedPlan.limits.active_admins < 1 ||
          selectedPlan.limits.active_employees < 1
        )
          throw new BadRequestException(
            'La modalidad individual requiere un plan o trial con cupo para propietario y profesional.',
          );
        if (!dto.owner_name?.trim() || !dto.owner_email?.trim())
          throw new BadRequestException('Indica el nombre y correo del propietario.');
        const email = dto.owner_email.trim().toLowerCase();
        if (await manager.getRepository(User).existsBy({ email }))
          throw new ConflictException('Ya existe un usuario con ese correo.');
        owner = await manager.getRepository(User).save(
          manager.getRepository(User).create({
            name: dto.owner_name.trim(),
            email,
            tenant_id: tenant.id,
            role: 'TENANT_ADMIN',
            is_active: true,
            password_hash: null,
            invited_at: new Date(),
            email_verified_at: null,
            onboarding_completed_at: null,
          }),
        );
        await manager.getRepository(Employee).save(
          manager.getRepository(Employee).create({
            tenant_id: tenant.id,
            name: owner.name,
            email: owner.email,
            owner_user_id: owner.id,
            is_active: true,
            schedule_timezone: billingAccount.timezone,
            slot_interval_minutes: 15,
          }),
        );
        tenant.primary_owner_user_id = owner.id;
        await manager.getRepository(Tenant).save(tenant);
      }
      await this.auditService.log(
        {
          actor_user_id: currentUser.sub,
          tenant_id: null,
          action: 'TENANT_CREATED',
          entity: 'tenant',
          entity_id: tenant.id,
          metadata: {
            name: tenant.name,
            slug: tenant.slug,
            operating_model: tenant.operating_model,
            primary_owner_user_id: tenant.primary_owner_user_id,
            initial_plan_id: selectedPlan?.id ?? null,
            initial_plan_name: selectedPlan?.name ?? null,
            initial_plan_interval: selectedPrice?.interval ?? null,
          },
        },
        manager,
      );
      return { tenant, selectedPlan, selectedPrice, owner };
    });

    const savedTenant = result.tenant;
    if (result.owner) {
      try {
        await this.accountAccess.issueTenantAdminInvitation(result.owner, currentUser);
        savedTenant.invitation_status = 'SENT';
      } catch {
        savedTenant.invitation_status = 'FAILED';
      }
    }

    return savedTenant;
  }

  async findBySlug(slug: string) {
    return this.tenantRepository.findOneBy({ slug: slug.trim().toLowerCase() });
  }

  async findOne(id: string): Promise<Tenant> {
    const tenant = await this.tenantRepository.findOneBy({ id });
    if (!tenant) {
      throw new NotFoundException('Negocio no encontrado.');
    }
    return tenant;
  }

  async findBusinessOverview(id: string) {
    const tenant = await this.findOne(id);
    const [settings, billingAccount, operational, administrators, recentBookings, recentActivity] =
      await Promise.all([
        this.tenantSettingsRepository.findOne({ where: { tenant_id: id } }),
        this.billingAccountsRepository.findOne({ where: { tenant_id: id } }),
        this.getOperationalSummaries([id]).then((map) => map.get(id) ?? this.emptySummary()),
        this.dataSource.query<
          Array<{
            id: string;
            name: string;
            email: string;
            is_active: boolean;
            email_verified_at: Date | null;
            invited_at: Date | null;
            onboarding_completed_at: Date | null;
            last_login_at: Date | null;
          }>
        >(
          `SELECT id, name, email, is_active, email_verified_at, invited_at,
                  onboarding_completed_at, last_login_at
           FROM users WHERE tenant_id = $1 AND role = 'TENANT_ADMIN'
           ORDER BY is_active DESC, created_at ASC`,
          [id],
        ),
        this.dataSource.query<
          Array<{
            id: string;
            customer_name: string;
            customer_email: string | null;
            status: string;
            start_at_utc: Date;
            total_price: string;
            currency: string;
            employee_name: string;
            service_names: string;
          }>
        >(
          `SELECT b.id, b.customer_name, b.customer_email, b.status, b.start_at_utc,
                  b.total_price, b.currency, e.name AS employee_name,
                  COALESCE(string_agg(bi.service_name_snapshot, ', ' ORDER BY bi.sort_order), '') AS service_names
           FROM bookings b
           JOIN employees e ON e.id = b.employee_id
           LEFT JOIN booking_items bi ON bi.booking_id = b.id
           WHERE b.tenant_id = $1
           GROUP BY b.id, e.name
           ORDER BY b.start_at_utc DESC LIMIT 10`,
          [id],
        ),
        this.dataSource.query<
          Array<{
            id: string;
            action: string;
            message: string | null;
            created_at: Date;
            actor_name: string | null;
          }>
        >(
          `SELECT a.id, a.action, a.message, a.created_at, u.name AS actor_name
           FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
           WHERE a.tenant_id = $1::uuid
              OR (a.entity = 'tenant' AND a.entity_id = $1::text)
           ORDER BY a.created_at DESC LIMIT 12`,
          [id],
        ),
      ]);

    const publicBookingPath = `/book/${encodeURIComponent(tenant.slug)}`;
    const configuration = {
      has_administrator: operational.administrators > 0,
      has_active_employee: operational.active_employees > 0,
      has_active_service: operational.active_services > 0,
      has_schedule: await this.hasTenantSchedule(id),
      has_public_contact: Boolean(tenant.public_email || tenant.phone),
      has_branding: Boolean(settings),
    };
    const billingCommercial = billingAccount
      ? (
          await this.dataSource.query<
            Array<{
              plan_id: string | null;
              plan_name: string | null;
              plan_code: string | null;
              subscription_id: string | null;
              subscription_status: string | null;
              current_period_end: Date | null;
              outstanding_balance_minor: string;
            }>
          >(
            `SELECT p.id AS plan_id, p.name AS plan_name, p.code AS plan_code,
                    s.id AS subscription_id, s.status AS subscription_status,
                    s.current_period_end,
                    COALESCE((SELECT sum(i.total_minor - COALESCE((SELECT sum(pay.amount_minor) FROM billing_payments pay WHERE pay.invoice_id=i.id AND pay.status='SUCCEEDED'),0)) FROM billing_invoices i
                              WHERE i.billing_account_id = ba.id AND i.status IN ('OPEN','PARTIALLY_PAID')), 0)::text
                      AS outstanding_balance_minor
             FROM billing_accounts ba
             LEFT JOIN LATERAL (
               SELECT * FROM billing_subscriptions candidate
               WHERE candidate.billing_account_id = ba.id
               ORDER BY CASE WHEN candidate.status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE')
                             THEN 0 ELSE 1 END,
                        candidate.created_at DESC LIMIT 1
             ) s ON true
             LEFT JOIN billing_plans p ON p.id = s.plan_id
             WHERE ba.id = $1::uuid`,
            [billingAccount.id],
          )
        )[0]
      : null;

    const subscription = billingAccount
      ? await this.dataSource.getRepository(BillingSubscription).findOne({
          where: { billing_account_id: billingAccount.id },
          order: { created_at: 'DESC' },
        })
      : null;
    const effectiveStatus = effectiveSubscriptionStatus(subscription);
    const hasCoverage = hasCommercialCoverage(effectiveStatus);
    const [paymentServices, paymentMethods] = await Promise.all([
      this.dataSource.getRepository(Service).findBy({ tenant_id: id, is_active: true }),
      this.dataSource.getRepository(PaymentMethod).findBy({ tenant_id: id }),
    ]);
    const payableIds = paymentServices
      .filter((service) => paymentChoices(service, paymentMethods).length > 0)
      .map((service) => service.id);
    const hasPayment = payableIds.length > 0;
    const [resources] = await this.dataSource.query<Array<{ ready: boolean }>>(
      `SELECT EXISTS (SELECT 1 FROM locations l
        JOIN employee_locations el ON el.location_id=l.id AND el.is_active=true
        JOIN employees e ON e.id=el.employee_id AND e.is_active=true AND e.tenant_id=l.tenant_id
        JOIN service_employees se ON se.employee_id=e.id
        JOIN services s ON s.id=se.service_id AND s.is_active=true AND s.tenant_id=l.tenant_id
        JOIN service_locations sl ON sl.service_id=s.id AND sl.location_id=l.id AND sl.is_active=true
        JOIN employee_schedule_rules r ON r.employee_id=e.id AND r.location_id=l.id AND r.is_active=true
        WHERE l.tenant_id=$1::uuid AND s.id=ANY($2::uuid[]) AND l.is_active=true AND l.is_public=true
          AND EXISTS (SELECT 1 FROM jsonb_array_elements(l.business_hours) h WHERE (h->>'is_open')::boolean=true AND (h->>'day_of_week')::int=r.day_of_week)) ready`,
      [id, payableIds],
    );
    let quotaAvailable = false;
    if (subscription && hasCoverage) {
      const window = consumptionWindow(
        subscription.current_period_start,
        subscription.current_period_end,
      );
      const [usage] = await this.dataSource.query<Array<{ count: string }>>(
        "SELECT count(*) FROM bookings WHERE tenant_id=$1::uuid AND created_at >= $2 AND created_at < $3 AND status <> 'CANCELLED'",
        [id, window.start, window.end],
      );
      quotaAvailable = Number(usage?.count ?? 0) < subscription.limits_snapshot.monthly_bookings;
    }
    const ready =
      hasPayment &&
      tenant.is_active &&
      (!tenant.setup_required || Boolean(tenant.setup_completed_at)) &&
      hasCoverage &&
      quotaAvailable &&
      resources?.ready === true &&
      operational.active_administrators > 0;
    return {
      tenant: {
        ...tenant,
        tenant_logo_url: settings?.logo_url?.trim() || null,
      },
      operational_summary: operational,
      configuration_health: {
        ...configuration,
        has_payment_method: hasPayment,
        has_commercial_coverage: hasCoverage,
        has_booking_quota: quotaAvailable,
        has_public_location_assignments: resources?.ready === true,
        ready_for_public_booking: ready,
      },
      public_booking: {
        path: publicBookingPath,
        enabled: ready,
      },
      administrators,
      recent_bookings: recentBookings,
      recent_activity: recentActivity,
      billing_summary: billingAccount
        ? {
            account_id: billingAccount.id,
            status:
              effectiveStatus === 'TRIALING'
                ? ('TRIAL' as const)
                : effectiveStatus === 'ACTIVE'
                  ? ('ACTIVE' as const)
                  : effectiveStatus === 'GRACE'
                    ? ('PAST_DUE' as const)
                    : effectiveStatus === 'CANCELED'
                      ? ('CANCELLED' as const)
                      : effectiveStatus === 'NOT_CONFIGURED' || effectiveStatus === 'SCHEDULED'
                        ? ('NOT_CONFIGURED' as const)
                        : ('SUSPENDED' as const),
            billing_email: billingAccount.billing_email,
            legal_name: billingAccount.legal_name,
            tax_id: billingAccount.tax_id,
            country_code: billingAccount.country_code,
            currency: billingAccount.currency,
            timezone: billingAccount.timezone,
            plan: billingCommercial?.plan_id
              ? {
                  id: billingCommercial.plan_id,
                  name: billingCommercial.plan_name,
                  code: billingCommercial.plan_code,
                }
              : null,
            subscription: billingCommercial?.subscription_id
              ? {
                  id: billingCommercial.subscription_id,
                  status: effectiveStatus,
                  current_period_end: billingCommercial.current_period_end,
                }
              : null,
            outstanding_balance_minor: Number(billingCommercial?.outstanding_balance_minor ?? 0),
          }
        : null,
    };
  }

  async findCurrentTenant(currentUser: CurrentJwtUser): Promise<Tenant> {
    if (!currentUser.tenant_id) {
      throw new NotFoundException('No hay un negocio asociado a esta cuenta.');
    }

    return this.findOne(currentUser.tenant_id);
  }

  async findAll(
    query: PaginationQueryDto,
  ): Promise<
    PaginatedResponse<
      Tenant & { tenant_logo_url: string | null; operational_summary: TenantOperationalSummary }
    >
  > {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const search = query.q?.trim();
    const [tenants, total] = await this.tenantRepository.findAndCount({
      where: search ? [{ name: ILike(`%${search}%`) }, { slug: ILike(`%${search}%`) }] : undefined,
      order: { created_at: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const logosByTenant = await this.getTenantLogosByTenantId(tenants.map((tenant) => tenant.id));
    const operationsByTenant = await this.getOperationalSummaries(
      tenants.map((tenant) => tenant.id),
    );

    const data = tenants.map((tenant) => ({
      ...tenant,
      tenant_logo_url: logosByTenant.get(tenant.id) ?? null,
      operational_summary: operationsByTenant.get(tenant.id) ?? this.emptySummary(),
    }));
    return {
      data,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private async getOperationalSummaries(
    tenantIds: string[],
  ): Promise<Map<string, TenantOperationalSummary>> {
    if (tenantIds.length === 0) return new Map();
    const rows = await this.dataSource.query<Array<Record<string, unknown>>>(
      `SELECT t.id AS tenant_id,
        (SELECT count(*) FROM users u WHERE u.tenant_id=t.id AND u.role='TENANT_ADMIN') AS administrators,
        (SELECT count(*) FROM users u WHERE u.tenant_id=t.id AND u.role='TENANT_ADMIN' AND u.is_active=true) AS active_administrators,
        (SELECT count(*) FROM employees e WHERE e.tenant_id=t.id) AS employees,
        (SELECT count(*) FROM employees e WHERE e.tenant_id=t.id AND e.is_active=true) AS active_employees,
        (SELECT count(*) FROM services s WHERE s.tenant_id=t.id) AS services,
        (SELECT count(*) FROM services s WHERE s.tenant_id=t.id AND s.is_active=true) AS active_services,
        (SELECT count(*) FROM customers c WHERE c.tenant_id=t.id) AS customers,
        (SELECT count(*) FROM customers c WHERE c.tenant_id=t.id AND c.total_bookings > 1) AS repeat_customers,
        (SELECT count(*) FROM bookings b WHERE b.tenant_id=t.id) AS bookings,
        (SELECT count(*) FROM bookings b WHERE b.tenant_id=t.id AND b.status IN ('PENDING','CONFIRMED','IN_PROGRESS')) AS active_bookings,
        (SELECT count(*) FROM bookings b WHERE b.tenant_id=t.id AND b.status='COMPLETED') AS completed_bookings,
        (SELECT count(*) FROM bookings b WHERE b.tenant_id=t.id AND b.status='CANCELLED') AS cancelled_bookings,
        (SELECT count(*) FROM bookings b WHERE b.tenant_id=t.id AND b.status='NO_SHOW') AS no_show_bookings,
        (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', revenue.currency, 'total', revenue.total) ORDER BY revenue.currency), '[]'::jsonb)
         FROM (SELECT b.currency, sum(b.total_price::numeric)::text AS total FROM bookings b
               WHERE b.tenant_id=t.id AND b.status='COMPLETED' GROUP BY b.currency) revenue) AS operational_revenue,
        GREATEST(
          (SELECT max(b.updated_at) FROM bookings b WHERE b.tenant_id=t.id),
          (SELECT max(u.last_login_at) FROM users u WHERE u.tenant_id=t.id),
          (SELECT max(a.created_at) FROM audit_logs a WHERE a.tenant_id=t.id)
        ) AS last_activity_at
       FROM tenants t WHERE t.id = ANY($1::uuid[])`,
      [tenantIds],
    );
    return new Map(
      rows.map((row) => [
        String(row.tenant_id),
        {
          administrators: Number(row.administrators ?? 0),
          active_administrators: Number(row.active_administrators ?? 0),
          employees: Number(row.employees ?? 0),
          active_employees: Number(row.active_employees ?? 0),
          services: Number(row.services ?? 0),
          active_services: Number(row.active_services ?? 0),
          customers: Number(row.customers ?? 0),
          repeat_customers: Number(row.repeat_customers ?? 0),
          bookings: Number(row.bookings ?? 0),
          active_bookings: Number(row.active_bookings ?? 0),
          completed_bookings: Number(row.completed_bookings ?? 0),
          cancelled_bookings: Number(row.cancelled_bookings ?? 0),
          no_show_bookings: Number(row.no_show_bookings ?? 0),
          operational_revenue: Array.isArray(row.operational_revenue)
            ? (row.operational_revenue as Array<{ currency: string; total: string }>).map(
                (entry) => ({
                  currency: String(entry.currency),
                  total: Number(entry.total).toFixed(2),
                }),
              )
            : [],
          last_activity_at:
            row.last_activity_at instanceof Date ||
            typeof row.last_activity_at === 'string' ||
            typeof row.last_activity_at === 'number'
              ? new Date(row.last_activity_at).toISOString()
              : null,
        },
      ]),
    );
  }

  private emptySummary(): TenantOperationalSummary {
    return {
      administrators: 0,
      active_administrators: 0,
      employees: 0,
      active_employees: 0,
      services: 0,
      active_services: 0,
      customers: 0,
      repeat_customers: 0,
      bookings: 0,
      active_bookings: 0,
      completed_bookings: 0,
      cancelled_bookings: 0,
      no_show_bookings: 0,
      operational_revenue: [],
      last_activity_at: null,
    };
  }

  private async hasTenantSchedule(tenantId: string): Promise<boolean> {
    const rows = await this.dataSource.query<Array<{ exists: boolean }>>(
      `SELECT EXISTS(
         SELECT 1 FROM employee_schedule_rules r
         JOIN employees e ON e.id = r.employee_id
         WHERE r.tenant_id = $1 AND r.is_active = true AND e.is_active = true
       ) AS exists`,
      [tenantId],
    );
    return rows[0]?.exists === true;
  }

  async update(id: string, dto: UpdateTenantDto, currentUser: CurrentJwtUser): Promise<Tenant> {
    const tenant = await this.findOne(id);
    const previousIsActive = tenant.is_active;

    if (dto.slug !== undefined) {
      const normalizedSlug = dto.slug.trim().toLowerCase();
      const existingTenant = await this.findBySlug(normalizedSlug);

      if (existingTenant && existingTenant.id !== tenant.id) {
        throw new ConflictException('Ya existe un negocio con ese slug.');
      }

      tenant.slug = normalizedSlug;
    }

    if (dto.name !== undefined) {
      tenant.name = dto.name.trim();
    }

    if (dto.is_active !== undefined) {
      tenant.is_active = dto.is_active;
    }

    const optionalTextFields = [
      'address_line',
      'city',
      'state',
      'country',
      'postal_code',
      'phone',
      'public_email',
    ] as const;

    for (const field of optionalTextFields) {
      if (dto[field] !== undefined) {
        tenant[field] = dto[field]?.trim() || null;
      }
    }

    const updated = await this.dataSource.transaction(async (manager) => {
      await lockTenantOperations(manager, id);
      const current = await manager.getRepository(Tenant).findOneByOrFail({ id });
      for (const field of ['name', 'slug', 'is_active', ...optionalTextFields] as const) {
        if (dto[field] !== undefined) Object.assign(current, { [field]: tenant[field] });
      }
      return manager.getRepository(Tenant).save(current);
    });
    const statusChanged = dto.is_active !== undefined && previousIsActive !== updated.is_active;
    const action = statusChanged
      ? updated.is_active
        ? 'TENANT_ENABLED'
        : 'TENANT_DISABLED'
      : 'TENANT_UPDATED';

    await this.auditService.log({
      actor_user_id: currentUser.sub,
      tenant_id: null,
      action,
      entity: 'tenant',
      entity_id: updated.id,
      metadata: {
        name: updated.name,
        slug: updated.slug,
        is_active: updated.is_active,
        updated_fields: Object.keys(dto),
      },
    });

    return updated;
  }

  async updateCurrentTenant(dto: UpdateTenantDto, currentUser: CurrentJwtUser): Promise<Tenant> {
    if (!currentUser.tenant_id) {
      throw new NotFoundException('No hay un negocio asociado a esta cuenta.');
    }

    const safeDto: UpdateTenantDto = {
      name: dto.name,
      address_line: dto.address_line,
      city: dto.city,
      state: dto.state,
      country: dto.country,
      postal_code: dto.postal_code,
      phone: dto.phone,
      public_email: dto.public_email,
    };

    return this.update(currentUser.tenant_id, safeDto, currentUser);
  }

  private async getTenantLogosByTenantId(tenantIds: string[]): Promise<Map<string, string | null>> {
    if (tenantIds.length === 0) {
      return new Map();
    }

    const rows = await this.tenantSettingsRepository
      .createQueryBuilder('settings')
      .select('settings.tenant_id', 'tenant_id')
      .addSelect('settings.logo_url', 'logo_url')
      .where('settings.tenant_id IN (:...tenantIds)', { tenantIds })
      .getRawMany<{
        tenant_id: string;
        logo_url: string | null;
      }>();

    return new Map(
      rows.map((row) => {
        const normalizedLogo = row.logo_url?.trim() || null;
        const logoUrl =
          normalizedLogo && normalizedLogo !== '/bukky-logo.svg' ? normalizedLogo : null;
        return [row.tenant_id, logoUrl];
      }),
    );
  }
}
