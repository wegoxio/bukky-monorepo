import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { BillingAccount } from './entities/billing-account.entity';
import { BillingPlan } from './entities/plan.entity';
import { BillingPlanPrice } from './entities/plan-price.entity';
import { BillingSubscription } from './entities/subscription.entity';
import { BillingInvoice } from './entities/invoice.entity';
import { BillingInvoiceItem } from './entities/invoice-item.entity';
import { BillingPayment } from './entities/payment.entity';
import { SelectPlanDto } from './dto/select-plan.dto';
import { RecordManualPaymentDto } from './dto/record-manual-payment.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { AssignPlanDto } from './dto/assign-plan.dto';
import { ManageSubscriptionDto } from './dto/manage-subscription.dto';
import { BillingEvent } from './entities/billing-event.entity';
import { BillingNotification } from './entities/billing-notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { BillingCoupon } from './entities/coupon.entity';
import { BillingCouponRedemption } from './entities/coupon-redemption.entity';
import { CreateCouponDto, UpdateCouponDto } from './dto/coupon.dto';
import { ManualUpgradeDto } from './dto/manual-upgrade.dto';
import { UpdateBillingAccountDto } from './dto/update-billing-account.dto';
import { BillingDocumentStorageService } from './services/billing-document-storage.service';
import { BillingInvoicePdfService } from './services/billing-invoice-pdf.service';
import {
  effectiveSubscriptionStatus,
  hasCommercialCoverage,
  consumptionWindow,
  addBillingMonths,
  renewalEnd,
} from './billing-policy';

type CurrentUser = { sub: string; role: 'SUPER_ADMIN' | 'TENANT_ADMIN'; tenant_id: string | null };

type UsageMetric =
  'active_admins' | 'active_employees' | 'active_services' | 'monthly_bookings' | 'locations';

/**
 * En modalidad Individual el modelo ya fija un administrador y un profesional activos, por lo que
 * alcanzar ese cupo no es un exceso del plan. El aviso de consumo solo aplica cuando el plan
 * contratado amplía esa base, es decir, cuando el negocio escala su plan.
 */
const INDIVIDUAL_BASELINE_LIMITS: Partial<Record<UsageMetric, number>> = {
  active_admins: 1,
  active_employees: 1,
  locations: 1,
};

function exceedsIndividualBaseline(metric: UsageMetric, limit: number): boolean {
  const baseline = INDIVIDUAL_BASELINE_LIMITS[metric];
  if (baseline === undefined) return true;
  return limit > baseline;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  constructor(
    @InjectRepository(BillingAccount) private readonly accounts: Repository<BillingAccount>,
    @InjectRepository(BillingPlan) private readonly plans: Repository<BillingPlan>,
    @InjectRepository(BillingPlanPrice) private readonly prices: Repository<BillingPlanPrice>,
    @InjectRepository(BillingSubscription)
    private readonly subscriptions: Repository<BillingSubscription>,
    @InjectRepository(BillingInvoice) private readonly invoices: Repository<BillingInvoice>,
    private readonly dataSource: DataSource,
    @InjectRepository(BillingPayment) private readonly payments?: Repository<BillingPayment>,
    @InjectRepository(BillingEvent) private readonly events?: Repository<BillingEvent>,
    @InjectRepository(BillingNotification)
    private readonly billingNotifications?: Repository<BillingNotification>,
    @InjectRepository(BillingCoupon) private readonly coupons?: Repository<BillingCoupon>,
    @InjectRepository(BillingCouponRedemption)
    private readonly couponRedemptions?: Repository<BillingCouponRedemption>,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService?: NotificationsService,
    @Inject(forwardRef(() => AuditService))
    private readonly auditService?: AuditService,
    private readonly documentStorage?: BillingDocumentStorageService,
    private readonly invoicePdf?: BillingInvoicePdfService,
  ) {}

  async processLifecycleBatch(now = new Date()) {
    const rows = await this.dataSource.query<
      Array<{ tenant_id: string; account_id: string; subscription_id: string }>
    >(
      `SELECT ba.tenant_id, ba.id account_id, s.id subscription_id
       FROM billing_accounts ba JOIN billing_subscriptions s ON s.billing_account_id=ba.id
       WHERE s.status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE')`,
      [],
    );
    let processed = 0;
    let failed = 0;
    for (const row of rows) {
      try {
        const context = await this.getTenantBilling(row.tenant_id, true);
        const subscription = context.subscription;
        if (!subscription) continue;
        if (subscription.pending_plan_id && subscription.current_period_end <= now) {
          await this.activatePendingChange(row.tenant_id, subscription);
          processed += 1;
          continue;
        }
        await this.refreshLifecycle(row.account_id);
        await this.queueLifecycleNotifications(row.tenant_id, now);
        if (
          subscription.status === 'ACTIVE' &&
          subscription.plan_price_id &&
          subscription.plan_price &&
          subscription.current_period_end.getTime() - now.getTime() <= 7 * 86400000
        ) {
          try {
            await this.requestPlan(row.tenant_id, {
              plan_price_id: subscription.plan_price_id,
              interval: subscription.plan_price.interval,
            });
            await this.recordEvent(
              row.tenant_id,
              row.account_id,
              'RENEWAL_INVOICE_CREATED',
              'Factura interna de renovación generada automáticamente.',
              null,
              subscription.id,
            );
          } catch (error) {
            if (!(error instanceof ConflictException)) throw error;
          }
        }
        processed += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(
          `Billing lifecycle failed for account ${row.account_id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return { processed, failed };
  }

  async dispatchBillingNotifications(now = new Date()) {
    if (!this.billingNotifications || !this.notificationsService) return { sent: 0, failed: 0 };
    await this.billingNotifications
      .createQueryBuilder()
      .update()
      .set({ status: 'PENDING' })
      .where("status = 'PROCESSING' AND updated_at < :stale", {
        stale: new Date(now.getTime() - 30 * 60000),
      })
      .execute();
    const candidates = await this.billingNotifications
      .createQueryBuilder('notification')
      .where("notification.status = 'PENDING'")
      .andWhere('(notification.next_attempt_at IS NULL OR notification.next_attempt_at <= :now)', {
        now,
      })
      .orderBy('notification.created_at', 'ASC')
      .take(50)
      .getMany();
    let sent = 0;
    let failed = 0;
    for (const notification of candidates) {
      const claimed = await this.billingNotifications.update(
        { id: notification.id, status: 'PENDING' },
        { status: 'PROCESSING', attempts: () => '"attempts" + 1' },
      );
      if (!claimed.affected) continue;
      try {
        await this.notificationsService.sendSystemEmail({
          to: { email: notification.recipient_email, name: notification.recipient_name },
          subject: notification.subject,
          html: notification.html,
          text: notification.text,
          idempotencyKey: notification.idempotency_key,
        });
        await this.billingNotifications.update(notification.id, {
          status: 'SENT',
          sent_at: now,
          last_error: null,
        });
        sent += 1;
      } catch (error) {
        await this.billingNotifications.update(notification.id, {
          status: notification.attempts + 1 >= 3 ? 'FAILED' : 'PENDING',
          next_attempt_at: new Date(now.getTime() + 15 * 60000),
          last_error: String(error).slice(0, 2000),
        });
        failed += 1;
      }
    }
    return { sent, failed };
  }

  async listPlans(includeInternal = false) {
    const plans = await this.plans.find({
      where: includeInternal ? {} : { is_active: true, is_public: true },
      order: { sort_order: 'ASC' },
    });
    const prices = await this.prices.find({ where: { is_active: true } });
    return plans.map((plan) => ({
      ...plan,
      prices: prices.filter((price) => price.plan_id === plan.id),
    }));
  }

  async updatePlan(planId: string, dto: UpdatePlanDto) {
    return this.dataSource.transaction(async (manager) => {
      const planRepository = manager.getRepository(BillingPlan);
      const plan = await planRepository.findOne({
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!plan) throw new NotFoundException('Plan no encontrado.');
      if (dto.name !== undefined) plan.name = dto.name.trim();
      if (dto.description !== undefined) plan.description = dto.description.trim() || null;
      if (dto.is_active !== undefined) plan.is_active = dto.is_active;
      if (dto.is_public !== undefined) plan.is_public = dto.is_public;
      if (dto.trial_days !== undefined) plan.trial_days = dto.trial_days;
      if (dto.sort_order !== undefined) plan.sort_order = dto.sort_order;
      if (dto.limits !== undefined) plan.limits = this.validateLimits(dto.limits);
      if (dto.features !== undefined) plan.features = this.validateFeatures(dto.features);
      await planRepository.save(plan);

      const priceRepository = manager.getRepository(BillingPlanPrice);
      for (const [interval, amount] of [
        ['MONTH', dto.monthly_amount_minor],
        ['YEAR', dto.yearly_amount_minor],
      ] as const) {
        if (amount === undefined || plan.code === 'TRIAL_90') continue;
        const price = await priceRepository.findOne({
          where: { plan_id: plan.id, interval, currency: 'USD', is_active: true },
        });
        if (price?.amount_minor === amount) continue;
        if (price) {
          price.is_active = false;
          price.archived_at = new Date();
          await priceRepository.save(price);
        }
        await priceRepository.save(
          priceRepository.create({
            plan_id: plan.id,
            interval,
            currency: 'USD',
            amount_minor: amount,
            is_active: true,
            valid_from: new Date(),
            archived_at: null,
          }),
        );
      }
      return this.listPlanWithPrices(plan.id, manager);
    });
  }

  async assignPlan(
    tenantId: string,
    dto: AssignPlanDto,
    assignedByUserId: string | null,
    accepted?: {
      priceId: string | null;
      limits: BillingPlan['limits'];
      features: BillingPlan['features'];
    },
  ) {
    if (dto.effective === 'END_OF_PERIOD') {
      return this.dataSource.transaction(async (manager) => {
        await manager.query('SELECT id FROM billing_accounts WHERE tenant_id=$1::uuid FOR UPDATE', [
          tenantId,
        ]);
        const context = await this.getTenantBilling(tenantId, true);
        if (!context.subscription)
          throw new NotFoundException('No existe una suscripción vigente.');
        if (
          !hasCommercialCoverage(effectiveSubscriptionStatus(context.subscription)) ||
          context.subscription.current_period_end <= new Date()
        )
          throw new BadRequestException(
            'El cambio al final del periodo requiere cobertura vigente con una fecha futura. Asigna el plan inmediatamente.',
          );
        const plan = await this.plans.findOneBy({ id: dto.plan_id });
        if (!plan?.is_active) throw new NotFoundException('Plan no disponible.');
        const price =
          plan.code === 'TRIAL_90'
            ? null
            : await this.prices.findOneBy({
                plan_id: plan.id,
                interval: dto.interval ?? 'MONTH',
                currency: context.account.currency,
                is_active: true,
              });
        if (plan.code !== 'TRIAL_90' && !price)
          throw new NotFoundException('Precio no disponible.');
        context.subscription.pending_plan_id = plan.id;
        context.subscription.pending_plan_price_id = price?.id ?? null;
        context.subscription.pending_terms = { limits: plan.limits, features: plan.features };
        context.subscription.pending_change_at = context.subscription.current_period_end;
        context.subscription.pending_change_reason = dto.reason.trim();
        context.subscription.pending_change_by_user_id = assignedByUserId;
        context.subscription.cancel_at_period_end = false;
        const saved = await manager.getRepository(BillingSubscription).save(context.subscription);
        await this.recordEvent(
          tenantId,
          context.account.id,
          'PLAN_CHANGE_SCHEDULED',
          `Cambio a ${plan.name} programado para el final del periodo.`,
          assignedByUserId,
          saved.id,
          null,
          { plan_id: plan.id, effective_at: saved.pending_change_at },
          manager,
        );
        return { subscription: saved, scheduled: true };
      });
    }
    const result = await this.dataSource.transaction(async (manager) => {
      const account = await manager.getRepository(BillingAccount).findOne({
        where: { tenant_id: tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
      const plan = await manager.getRepository(BillingPlan).findOneBy({ id: dto.plan_id });
      if (!plan || (!accepted && !plan.is_active))
        throw new NotFoundException('Plan no disponible.');
      const startsAt = dto.starts_at ? new Date(dto.starts_at) : new Date();
      if (Number.isNaN(startsAt.getTime()))
        throw new BadRequestException('Fecha de inicio inválida.');
      let price: BillingPlanPrice | null = null;
      if (startsAt.getTime() > Date.now())
        throw new BadRequestException(
          'Utiliza el cambio al final del periodo para programar un plan futuro.',
        );
      let periodEnd = new Date(startsAt);
      const isTrial = plan.code === 'TRIAL_90';
      if (isTrial) periodEnd.setUTCDate(periodEnd.getUTCDate() + Math.max(1, plan.trial_days));
      else {
        if (!dto.interval) throw new BadRequestException('Debes indicar periodo mensual o anual.');
        price = accepted?.priceId
          ? await manager
              .getRepository(BillingPlanPrice)
              .findOneBy({ id: accepted.priceId, plan_id: plan.id })
          : await manager.getRepository(BillingPlanPrice).findOneBy({
              plan_id: plan.id,
              interval: dto.interval,
              currency: account.currency,
              is_active: true,
            });
        if (!price)
          throw new NotFoundException('El plan no tiene un precio activo para ese periodo.');
        periodEnd = addBillingMonths(startsAt, dto.interval === 'YEAR' ? 12 : 1);
      }
      const now = new Date();
      const previousSubscription = await manager.getRepository(BillingSubscription).findOne({
        where: { billing_account_id: account.id },
        relations: { plan: true },
        order: { created_at: 'DESC' },
      });
      await manager.getRepository(BillingSubscription).update(
        {
          billing_account_id: account.id,
          status: In(['TRIALING', 'ACTIVE', 'PAST_DUE', 'GRACE']),
        },
        { status: 'EXPIRED' },
      );
      const subscription = await manager.getRepository(BillingSubscription).save(
        manager.getRepository(BillingSubscription).create({
          billing_account_id: account.id,
          plan_id: plan.id,
          plan_price_id: price?.id ?? null,
          status: isTrial ? 'TRIALING' : 'ACTIVE',
          current_period_start: startsAt,
          current_period_end: periodEnd,
          trial_end_at: isTrial ? periodEnd : null,
          grace_end_at: null,
          cancel_at_period_end: false,
          canceled_at: null,
          limits_snapshot: accepted?.limits ?? plan.limits,
          features_snapshot: accepted?.features ?? plan.features,
          assignment_source: 'ADMIN',
          assigned_by_user_id: assignedByUserId,
          assignment_reason: dto.reason.trim(),
        }),
      );
      account.status = isTrial ? 'TRIAL' : 'ACTIVE';
      await manager.getRepository(BillingAccount).save(account);
      const result = {
        subscription,
        plan,
        previousPlan: previousSubscription?.plan
          ? { id: previousSubscription.plan.id, name: previousSubscription.plan.name }
          : null,
        assignment: { reason: dto.reason.trim(), assigned_at: now },
      };
      await this.recordEvent(
        tenantId,
        result.subscription.billing_account_id,
        'PLAN_ASSIGNED',
        `Plan actualizado de ${result.previousPlan?.name ?? 'Sin plan'} a ${result.plan.name} manualmente con efecto inmediato.`,
        assignedByUserId,
        result.subscription.id,
        null,
        {
          previous_plan_id: result.previousPlan?.id ?? null,
          previous_plan_name: result.previousPlan?.name ?? null,
          plan_id: result.subscription.plan_id,
          plan_name: result.plan.name,
          reason: dto.reason.trim(),
        },
        manager,
      );
      return result;
    });

    return result;
  }

  async getMine(user: CurrentUser) {
    if (!user.tenant_id) throw new BadRequestException('La cuenta no tiene un negocio asociado.');
    return this.getTenantBilling(user.tenant_id);
  }

  async getTenantBilling(tenantId: string, includeInternalPlans = false) {
    const account = await this.accounts.findOne({ where: { tenant_id: tenantId } });
    if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
    const [tenant] = await this.dataSource.query<
      Array<{
        id: string;
        name: string;
        slug: string;
        operating_model: 'SOLO_PROVIDER' | 'TEAM';
      }>
    >('SELECT id,name,slug,operating_model FROM tenants WHERE id=$1::uuid LIMIT 1', [tenantId]);
    if (!tenant) throw new NotFoundException('Negocio no encontrado.');
    const subscription = await this.subscriptions
      .createQueryBuilder('subscription')
      .leftJoinAndSelect('subscription.plan', 'plan')
      .leftJoinAndSelect('subscription.plan_price', 'plan_price')
      .where('subscription.billing_account_id = :accountId', { accountId: account.id })
      .orderBy(
        `CASE WHEN subscription.status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE') THEN 0 ELSE 1 END`,
        'ASC',
      )
      .addOrderBy('subscription.created_at', 'DESC')
      .getOne();
    const effectiveStatus = effectiveSubscriptionStatus(subscription);
    if (subscription && effectiveStatus !== 'SCHEDULED' && effectiveStatus !== 'NOT_CONFIGURED') {
      subscription.status = effectiveStatus;
      account.status =
        effectiveStatus === 'TRIALING'
          ? 'TRIAL'
          : effectiveStatus === 'ACTIVE'
            ? 'ACTIVE'
            : effectiveStatus === 'GRACE'
              ? 'PAST_DUE'
              : effectiveStatus === 'CANCELED'
                ? 'CANCELLED'
                : 'SUSPENDED';
    }
    const invoices = await this.invoices.find({
      where: { billing_account_id: account.id },
      order: { created_at: 'DESC' },
      take: 20,
    });
    const payments = this.payments
      ? await this.payments.find({
          where: { billing_account_id: account.id },
          order: { created_at: 'DESC' },
          take: 20,
        })
      : [];
    const events = this.events
      ? await this.events.find({
          where: { tenant_id: tenantId },
          order: { created_at: 'DESC' },
          take: 50,
        })
      : [];
    return {
      tenant,
      account,
      subscription,
      usage: subscription ? await this.getUsage(tenantId, subscription) : null,
      invoices,
      payments,
      events,
      plans: await this.listPlans(includeInternalPlans),
    };
  }

  async getPlatformOverview() {
    const [summary] = await this.dataSource.query<Array<Record<string, string>>>(`
      SELECT
        (SELECT count(*) FROM billing_subscriptions WHERE status='TRIALING') trials_active,
        (SELECT count(*) FROM billing_subscriptions WHERE status='ACTIVE') subscriptions_active,
        (SELECT count(*) FROM billing_subscriptions WHERE status IN ('GRACE','PAST_DUE')) past_due,
        (SELECT count(*) FROM billing_subscriptions WHERE status='CANCELED') canceled,
        (SELECT count(*) FROM billing_invoices WHERE status IN ('OPEN','PARTIALLY_PAID')) invoices_open,
        (SELECT COALESCE(sum(i.total_minor - COALESCE(p.paid_minor,0)),0)
         FROM billing_invoices i LEFT JOIN (
           SELECT invoice_id,sum(amount_minor) paid_minor FROM billing_payments WHERE status='SUCCEEDED' GROUP BY invoice_id
         ) p ON p.invoice_id=i.id WHERE i.status IN ('OPEN','PARTIALLY_PAID')) outstanding_minor,
        (SELECT COALESCE(sum(amount_minor),0) FROM billing_payments WHERE status='SUCCEEDED') collected_minor,
        (SELECT COALESCE(sum(CASE WHEN pp.interval='YEAR' THEN pp.amount_minor/12.0 ELSE pp.amount_minor END),0)
         FROM billing_subscriptions s JOIN billing_plan_prices pp ON pp.id=s.plan_price_id WHERE s.status='ACTIVE') mrr_minor,
        (SELECT count(DISTINCT billing_account_id) FROM billing_payments WHERE status='SUCCEEDED') converted_accounts
    `);
    const byPlan = await this.dataSource.query<
      Array<{ code: string; name: string; count: string }>
    >(`
      SELECT p.code,p.name,count(*) count FROM billing_subscriptions s JOIN billing_plans p ON p.id=s.plan_id
      WHERE s.status IN ('TRIALING','ACTIVE','GRACE','PAST_DUE') GROUP BY p.id,p.code,p.name ORDER BY count(*) DESC
    `);
    const upcoming = await this.dataSource.query<Array<Record<string, unknown>>>(`
      SELECT t.id tenant_id,t.name tenant_name,p.name plan_name,s.status,s.current_period_end
      FROM billing_subscriptions s JOIN billing_accounts ba ON ba.id=s.billing_account_id
      JOIN tenants t ON t.id=ba.tenant_id JOIN billing_plans p ON p.id=s.plan_id
      WHERE s.status IN ('TRIALING','ACTIVE','GRACE','PAST_DUE')
      ORDER BY s.current_period_end ASC LIMIT 20
    `);
    return {
      summary,
      by_plan: byPlan.map((row) => ({ ...row, count: Number(row.count) })),
      upcoming,
    };
  }

  async getInvoiceDocument(invoiceId: string, user: CurrentUser) {
    const rows = await this.dataSource.query<Array<Record<string, unknown>>>(
      `
      SELECT i.*,ba.tenant_id,ba.legal_name,ba.billing_email,ba.tax_id,ba.country_code,
             t.name tenant_name,t.slug tenant_slug,t.address_line,t.city,t.state,t.country,
             t.postal_code,t.phone,t.public_email
      FROM billing_invoices i JOIN billing_accounts ba ON ba.id=i.billing_account_id
      JOIN tenants t ON t.id=ba.tenant_id WHERE i.id=$1::uuid
    `,
      [invoiceId],
    );
    const invoice = rows[0];
    if (!invoice) throw new NotFoundException('Factura interna no encontrada.');
    if (user.role === 'TENANT_ADMIN' && invoice.tenant_id !== user.tenant_id)
      throw new NotFoundException('Factura interna no encontrada.');
    const snapshot = (invoice.metadata as Record<string, unknown> | undefined)?.customer_snapshot;
    if (snapshot && typeof snapshot === 'object') Object.assign(invoice, snapshot);
    const items = await this.dataSource.query<Array<Record<string, unknown>>>(
      `SELECT * FROM billing_invoice_items WHERE invoice_id=$1::uuid ORDER BY created_at`,
      [invoiceId],
    );
    const payments = await this.dataSource.query<Array<Record<string, unknown>>>(
      `SELECT id,provider,method,provider_reference,status,currency,amount_minor,paid_at,metadata,created_at FROM billing_payments WHERE invoice_id=$1::uuid ORDER BY paid_at,created_at`,
      [invoiceId],
    );
    return {
      invoice,
      items,
      payments,
      document: {
        kind: 'INTERNAL_COMMERCIAL_DOCUMENT',
        fiscal: false,
        disclaimer:
          'Documento interno no fiscal. No constituye factura fiscal ni comprobante tributario.',
      },
    };
  }

  async downloadInvoicePdf(invoiceId: string, user: CurrentUser) {
    const document = await this.getInvoiceDocument(invoiceId, user);
    const invoice = document.invoice;
    let key = typeof invoice.document_key === 'string' ? invoice.document_key : null;
    let body: Buffer;
    if (key && invoice.status === 'VOID' && this.documentStorage?.isConfigured()) {
      body = await this.documentStorage.get(key);
    } else {
      if (!this.invoicePdf) throw new BadRequestException('Generador PDF no disponible.');
      body = this.invoicePdf.generate(document);
      if (this.documentStorage?.isConfigured()) {
        const tenantKey = typeof invoice.tenant_id === 'string' ? invoice.tenant_id : 'unknown';
        const invoiceNumber = typeof invoice.number === 'string' ? invoice.number : invoiceId;
        key = `billing/invoices/${tenantKey}/${invoiceId}/${invoiceNumber}.pdf`;
        await this.documentStorage.put(key, body);
        await this.invoices.update(invoiceId, {
          document_key: key,
          document_sha256: createHash('sha256').update(body).digest('hex'),
          document_generated_at: new Date(),
        });
      }
    }
    return {
      body,
      filename: `${typeof invoice.number === 'string' ? invoice.number : 'factura'}.pdf`,
    };
  }

  async listCoupons() {
    return this.coupons?.find({ order: { created_at: 'DESC' } }) ?? [];
  }

  async createCoupon(dto: CreateCouponDto) {
    if (!this.coupons) throw new BadRequestException('Cupones no disponibles.');
    const code = dto.code.trim().toUpperCase();
    if (dto.discount_type === 'PERCENT' && dto.discount_value > 100)
      throw new BadRequestException('El porcentaje no puede superar 100%.');
    const coupon = this.coupons.create({
      code,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      discount_type: dto.discount_type,
      discount_value: dto.discount_value,
      currency: 'USD',
      is_active: true,
      valid_from: dto.valid_from ? new Date(dto.valid_from) : null,
      valid_until: dto.valid_until ? new Date(dto.valid_until) : null,
      max_redemptions: dto.max_redemptions ?? null,
      redemption_count: 0,
      metadata: {},
    });
    try {
      return await this.coupons.save(coupon);
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ConflictException('El código ya existe.');
      throw error;
    }
  }

  async updateCoupon(id: string, dto: UpdateCouponDto) {
    if (!this.coupons) throw new BadRequestException('Cupones no disponibles.');
    const coupon = await this.coupons.findOneBy({ id });
    if (!coupon) throw new NotFoundException('Cupón no encontrado.');
    if (dto.name !== undefined) coupon.name = dto.name.trim();
    if (dto.description !== undefined) coupon.description = dto.description.trim() || null;
    if (dto.is_active !== undefined) coupon.is_active = dto.is_active;
    if (dto.valid_from !== undefined)
      coupon.valid_from = dto.valid_from ? new Date(dto.valid_from) : null;
    if (dto.valid_until !== undefined)
      coupon.valid_until = dto.valid_until ? new Date(dto.valid_until) : null;
    if (dto.max_redemptions !== undefined) coupon.max_redemptions = dto.max_redemptions;
    return this.coupons.save(coupon);
  }

  async updateBillingAccount(tenantId: string, dto: UpdateBillingAccountDto) {
    const account = await this.accounts.findOneBy({ tenant_id: tenantId });
    if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
    Object.assign(
      account,
      Object.fromEntries(
        Object.entries(dto).map(([key, value]) => [
          key,
          typeof value === 'string' ? value.trim() : value,
        ]),
      ),
    );
    return this.accounts.save(account);
  }

  async selectMine(dto: SelectPlanDto, user: CurrentUser) {
    if (!user.tenant_id) throw new BadRequestException('La cuenta no tiene un negocio asociado.');
    return this.requestPlan(user.tenant_id, dto);
  }

  async requestPlanChange(dto: SelectPlanDto, user: CurrentUser) {
    if (!user.tenant_id) throw new BadRequestException('La cuenta no tiene un negocio asociado.');
    const account = await this.accounts.findOne({ where: { tenant_id: user.tenant_id } });
    if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
    const price = await this.prices.findOne({
      where: { id: dto.plan_price_id, interval: dto.interval, is_active: true },
      relations: { plan: true },
    });
    if (!price?.plan?.is_active || !price.plan.is_public) {
      throw new NotFoundException('Plan no disponible.');
    }
    const [context] = await this.dataSource.query<
      Array<{
        tenant_name: string;
        requester_name: string;
        requester_email: string;
        current_plan_name: string | null;
        current_plan_sort_order: number | null;
      }>
    >(
      `SELECT t.name tenant_name,u.name requester_name,u.email requester_email,
              p.name current_plan_name,p.sort_order current_plan_sort_order
       FROM tenants t JOIN users u ON u.id=$2::uuid
       LEFT JOIN billing_accounts ba ON ba.tenant_id=t.id
       LEFT JOIN billing_subscriptions s ON s.billing_account_id=ba.id AND s.status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE')
       LEFT JOIN billing_plans p ON p.id=s.plan_id
       WHERE t.id=$1::uuid LIMIT 1`,
      [user.tenant_id, user.sub],
    );
    const requestKind =
      context?.current_plan_sort_order == null ||
      price.plan.sort_order > context.current_plan_sort_order
        ? 'UPGRADE'
        : 'PLAN_CHANGE';
    await this.recordEvent(
      user.tenant_id,
      account.id,
      `${requestKind}_REQUESTED`,
      `${context?.tenant_name ?? 'El negocio'} solicitó ${requestKind === 'UPGRADE' ? 'un upgrade' : 'cambiar'} al plan ${price.plan.name}.`,
      user.sub,
      null,
      null,
      { plan_id: price.plan.id, plan_price_id: price.id, interval: price.interval },
    );
    await this.queuePlanChangeRequest({
      tenantId: user.tenant_id,
      accountId: account.id,
      tenantName: context?.tenant_name ?? 'Negocio Bukky',
      requesterName: context?.requester_name ?? 'Administrador del negocio',
      requesterEmail: context?.requester_email ?? '',
      currentPlanName: context?.current_plan_name ?? 'Sin plan',
      requestedPlanName: price.plan.name,
      priceId: price.id,
      interval: price.interval,
      amountMinor: price.amount_minor,
      currency: price.currency,
      requestKind,
    });
    return {
      requested: true,
      plan: price.plan.name,
      interval: price.interval,
      request_kind: requestKind,
    };
  }

  async requestPlan(tenantId: string, dto: SelectPlanDto, actorUserId: string | null = null) {
    const account = await this.accounts.findOne({ where: { tenant_id: tenantId } });
    if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
    const price = await this.prices.findOne({
      where: { id: dto.plan_price_id, interval: dto.interval },
      relations: { plan: true },
    });
    const currentContract = await this.subscriptions.findOne({
      where: { billing_account_id: account.id },
      order: { created_at: 'DESC' },
    });
    const contracted =
      price && currentContract?.plan_price_id === price.id ? currentContract : null;
    if (
      !price ||
      (!contracted && (!price.is_active || !price.plan.is_public || !price.plan.is_active))
    )
      throw new NotFoundException('Precio de plan no disponible.');
    const existing = await this.invoices.findOne({
      where: {
        billing_account_id: account.id,
        plan_price_id: price.id,
        status: In(['OPEN', 'PARTIALLY_PAID']),
      },
    });
    if (existing) throw new ConflictException('Ya existe una factura pendiente para este plan.');
    const dueAt = new Date();
    dueAt.setDate(dueAt.getDate() + 7);
    const invoice = await this.dataSource.transaction(async (manager) => {
      const invoice = await manager.getRepository(BillingInvoice).save(
        manager.getRepository(BillingInvoice).create({
          number: `BKY-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`,
          billing_account_id: account.id,
          subscription_id: null,
          plan_price_id: price.id,
          status: 'OPEN',
          currency: price.currency,
          subtotal_minor: price.amount_minor,
          tax_minor: 0,
          total_minor: price.amount_minor,
          due_at: dueAt,
          paid_at: null,
          metadata: {
            requested_plan_code: price.plan.code,
            interval: price.interval,
            customer_snapshot: await this.snapshotInvoiceCustomer(manager, account.id),
            limits_snapshot: contracted?.limits_snapshot ?? price.plan.limits,
            features_snapshot: contracted?.features_snapshot ?? price.plan.features,
          },
        }),
      );
      await manager.getRepository(BillingInvoiceItem).save(
        manager.getRepository(BillingInvoiceItem).create({
          invoice_id: invoice.id,
          description: `${price.plan.name} - ${price.interval === 'YEAR' ? 'anual' : 'mensual'}`,
          quantity: 1,
          unit_amount_minor: price.amount_minor,
          amount_minor: price.amount_minor,
        }),
      );
      await this.recordEvent(
        tenantId,
        account.id,
        'INVOICE_CREATED',
        `Documento interno ${invoice.number} generado por ${invoice.total_minor / 100} ${invoice.currency}.`,
        actorUserId,
        null,
        invoice.id,
        {},
        manager,
      );
      return invoice;
    });

    await this.queueBillingMessage(
      tenantId,
      account.id,
      `invoice-created-${invoice.id}`,
      'INVOICE_CREATED',
      `Bukky: documento ${invoice.number} disponible`,
      `Se generó el documento interno ${invoice.number} por ${invoice.total_minor / 100} ${invoice.currency}. Vence el ${invoice.due_at.toLocaleDateString('es-VE')}.`,
    );
    return invoice;
  }

  async recordManualPayment(
    tenantId: string,
    dto: RecordManualPaymentDto,
    actorUserId: string | null = null,
  ) {
    return this.recordManualPaymentV2(tenantId, dto, actorUserId);
  }

  private async recordManualPaymentV2(
    tenantId: string,
    dto: RecordManualPaymentDto,
    actorUserId: string | null,
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const account = await manager.getRepository(BillingAccount).findOne({
        where: { tenant_id: tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
      const invoice = await manager.getRepository(BillingInvoice).findOne({
        where: { id: dto.invoice_id, billing_account_id: account.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!invoice) throw new NotFoundException('Factura no encontrada.');
      const result = await this.applyManualPayment(manager, account, invoice, dto, actorUserId);
      await this.recordEvent(
        tenantId,
        result.invoice.billing_account_id,
        result.activated ? 'PLAN_UPGRADED' : 'PARTIAL_PAYMENT_RECORDED',
        result.activated
          ? `Plan actualizado de ${result.previousPlan?.name ?? 'Sin plan'} a ${result.newPlan?.name ?? 'nuevo plan'} mediante pago manual.`
          : `Abono registrado para ${result.invoice.number}. Saldo pendiente: ${result.remainingMinor / 100} ${result.invoice.currency}.`,
        actorUserId,
        result.subscription?.id ?? null,
        result.invoice.id,
        {
          reference: dto.reference.trim(),
          amount_minor: dto.amount_minor,
          remaining_minor: result.remainingMinor,
          method: dto.method,
        },
        manager,
      );
      return result;
    });

    if (result.activated) await this.tryPersistInvoicePdf(result.invoice.id, tenantId);
    return result;
  }

  async manualUpgrade(tenantId: string, dto: ManualUpgradeDto, actorUserId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const account = await manager.getRepository(BillingAccount).findOne({
        where: { tenant_id: tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) throw new NotFoundException('Cuenta de facturación no encontrada.');
      const price = await manager.getRepository(BillingPlanPrice).findOne({
        where: { id: dto.plan_price_id, interval: dto.interval, is_active: true },
        relations: { plan: true },
      });
      if (!price?.plan?.is_active) throw new NotFoundException('Precio de plan no disponible.');
      const dueAt = new Date();
      dueAt.setDate(dueAt.getDate() + 7);
      let discountMinor = 0;
      let coupon: BillingCoupon | null = null;
      if (dto.coupon_code?.trim()) {
        coupon = await manager.getRepository(BillingCoupon).findOne({
          where: { code: dto.coupon_code.trim().toUpperCase() },
          lock: { mode: 'pessimistic_write' },
        });
        this.assertCouponAvailable(coupon, price.currency);
        discountMinor =
          coupon!.discount_type === 'PERCENT'
            ? Math.floor((price.amount_minor * coupon!.discount_value) / 100)
            : Math.min(price.amount_minor, coupon!.discount_value);
      }
      const invoice = await manager.getRepository(BillingInvoice).save(
        manager.getRepository(BillingInvoice).create({
          number: `BKY-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`,
          billing_account_id: account.id,
          subscription_id: null,
          plan_price_id: price.id,
          status: 'OPEN',
          currency: price.currency,
          subtotal_minor: price.amount_minor,
          tax_minor: 0,
          discount_minor: discountMinor,
          total_minor: price.amount_minor - discountMinor,
          due_at: dueAt,
          paid_at: null,
          coupon_id: coupon?.id ?? null,
          coupon_code: coupon?.code ?? null,
          document_key: null,
          document_sha256: null,
          document_generated_at: null,
          metadata: {
            requested_plan_code: price.plan.code,
            interval: price.interval,
            customer_snapshot: await this.snapshotInvoiceCustomer(manager, account.id),
            limits_snapshot: price.plan.limits,
            features_snapshot: price.plan.features,
          },
        }),
      );
      await manager.getRepository(BillingInvoiceItem).save(
        manager.getRepository(BillingInvoiceItem).create({
          invoice_id: invoice.id,
          description: `${price.plan.name} - ${price.interval === 'YEAR' ? 'anual' : 'mensual'}`,
          quantity: 1,
          unit_amount_minor: price.amount_minor,
          amount_minor: price.amount_minor,
        }),
      );
      if (coupon) {
        coupon.redemption_count += 1;
        await manager.getRepository(BillingCoupon).save(coupon);
        await manager.getRepository(BillingCouponRedemption).save(
          manager.getRepository(BillingCouponRedemption).create({
            coupon_id: coupon.id,
            invoice_id: invoice.id,
            billing_account_id: account.id,
            discount_minor: discountMinor,
            code_snapshot: coupon.code,
            metadata: {
              discount_type: coupon.discount_type,
              discount_value: coupon.discount_value,
            },
          }),
        );
      }
      const result = await this.applyManualPayment(
        manager,
        account,
        invoice,
        {
          ...dto.payment,
          invoice_id: invoice.id,
          amount_minor: dto.payment.amount_minor,
        },
        actorUserId,
      );
      await this.recordEvent(
        tenantId,
        result.invoice.billing_account_id,
        result.activated ? 'PLAN_UPGRADED' : 'PARTIAL_PAYMENT_RECORDED',
        result.activated
          ? `Upgrade a ${result.newPlan?.name} procesado de forma atómica.`
          : `Factura ${result.invoice.number} creada con pago parcial.`,
        actorUserId,
        result.subscription?.id ?? null,
        result.invoice.id,
        {
          amount_minor: dto.payment.amount_minor,
          method: dto.payment.method,
          coupon_code: dto.coupon_code ?? null,
        },
        manager,
      );
      return result;
    });

    if (result.activated) await this.tryPersistInvoicePdf(result.invoice.id, tenantId);
    return result;
  }

  private async applyManualPayment(
    manager: EntityManager,
    account: BillingAccount,
    invoice: BillingInvoice,
    dto: RecordManualPaymentDto,
    actorUserId: string | null,
  ) {
    if (!['OPEN', 'PARTIALLY_PAID'].includes(invoice.status))
      throw new ConflictException('La factura ya fue procesada.');
    const duplicate = await manager
      .getRepository(BillingPayment)
      .findOne({ where: { provider_reference: dto.reference.trim() } });
    if (duplicate) throw new ConflictException('La referencia de pago ya fue utilizada.');
    const [{ paid_minor = '0' } = {}] = await manager.query<Array<{ paid_minor: string }>>(
      `SELECT COALESCE(sum(amount_minor),0)::text paid_minor FROM billing_payments WHERE invoice_id=$1::uuid AND status='SUCCEEDED'`,
      [invoice.id],
    );
    const paidBefore = Number(paid_minor);
    if (dto.amount_minor > invoice.total_minor - paidBefore)
      throw new BadRequestException('El pago supera el saldo pendiente.');
    const paidAt = dto.paid_at ? new Date(dto.paid_at) : new Date();
    await manager.getRepository(BillingPayment).save(
      manager.getRepository(BillingPayment).create({
        invoice_id: invoice.id,
        billing_account_id: account.id,
        provider: 'MANUAL',
        method: dto.method,
        provider_reference: dto.reference.trim(),
        status: 'SUCCEEDED',
        currency: invoice.currency,
        amount_minor: dto.amount_minor,
        paid_at: paidAt,
        metadata: { note: dto.note?.trim() || null, actor_user_id: actorUserId },
      }),
    );
    const remainingMinor = invoice.total_minor - paidBefore - dto.amount_minor;
    if (remainingMinor > 0) {
      invoice.status = 'PARTIALLY_PAID';
      await manager.getRepository(BillingInvoice).save(invoice);
      return {
        invoice,
        subscription: null,
        previousPlan: null,
        newPlan: null,
        activated: false,
        remainingMinor,
      };
    }
    if (!invoice.plan_price_id) {
      invoice.status = 'PAID';
      invoice.paid_at = paidAt;
      await manager.getRepository(BillingInvoice).save(invoice);
      return {
        invoice,
        subscription: null,
        previousPlan: null,
        newPlan: null,
        activated: false,
        remainingMinor: 0,
      };
    }
    const price = await manager
      .getRepository(BillingPlanPrice)
      .findOne({ where: { id: invoice.plan_price_id }, relations: { plan: true } });
    if (!price) throw new NotFoundException('El precio contratado ya no existe.');
    const now = new Date();
    const currentSubscription = await manager.getRepository(BillingSubscription).findOne({
      where: { billing_account_id: account.id },
      relations: { plan: true },
      order: { created_at: 'DESC' },
    });
    const periodStart =
      currentSubscription?.plan_id === price.plan_id &&
      hasCommercialCoverage(effectiveSubscriptionStatus(currentSubscription)) &&
      currentSubscription.current_period_end > now
        ? currentSubscription.current_period_end
        : now;
    const periodEnd =
      currentSubscription && periodStart > now
        ? renewalEnd(
            currentSubscription.current_period_start,
            periodStart,
            price.interval === 'YEAR' ? 12 : 1,
          )
        : addBillingMonths(periodStart, price.interval === 'YEAR' ? 12 : 1);
    if (currentSubscription?.pending_plan_id && periodStart > now)
      throw new ConflictException(
        'Existe un cambio de plan programado. Resuelve ese cambio antes de anticipar otra renovación.',
      );
    if (
      currentSubscription &&
      periodStart > now &&
      hasCommercialCoverage(effectiveSubscriptionStatus(currentSubscription))
    ) {
      // Prepayment extends the existing contract without resetting monthly consumption.
      currentSubscription.current_period_end = periodEnd;
      currentSubscription.grace_end_at = null;
      currentSubscription.cancel_at_period_end = false;
      await manager.getRepository(BillingSubscription).save(currentSubscription);
      invoice.status = 'PAID';
      invoice.paid_at = paidAt;
      invoice.subscription_id = currentSubscription.id;
      invoice.metadata = {
        ...invoice.metadata,
        coverage_start: periodStart.toISOString(),
        coverage_end: periodEnd.toISOString(),
      };
      await manager.getRepository(BillingInvoice).save(invoice);
      return {
        invoice,
        subscription: currentSubscription,
        previousPlan: { id: price.plan.id, name: price.plan.name },
        newPlan: { id: price.plan.id, name: price.plan.name },
        activated: true,
        remainingMinor: 0,
      };
    }
    await manager
      .getRepository(BillingSubscription)
      .update(
        { billing_account_id: account.id, status: In(['TRIALING', 'ACTIVE', 'PAST_DUE', 'GRACE']) },
        { status: 'EXPIRED' },
      );
    const subscription = await manager.getRepository(BillingSubscription).save(
      manager.getRepository(BillingSubscription).create({
        billing_account_id: account.id,
        plan_id: price.plan_id,
        plan_price_id: price.id,
        status: 'ACTIVE',
        current_period_start: periodStart,
        current_period_end: periodEnd,
        trial_end_at: null,
        grace_end_at: null,
        cancel_at_period_end: false,
        canceled_at: null,
        limits_snapshot:
          (invoice.metadata.limits_snapshot as BillingPlan['limits']) ?? price.plan.limits,
        features_snapshot:
          (invoice.metadata.features_snapshot as BillingPlan['features']) ?? price.plan.features,
        assignment_source: 'MANUAL_PAYMENT',
        assigned_by_user_id: actorUserId,
        assignment_reason: dto.note?.trim() || null,
      }),
    );
    invoice.status = 'PAID';
    invoice.paid_at = paidAt;
    invoice.subscription_id = subscription.id;
    await manager.getRepository(BillingInvoice).save(invoice);
    account.status = 'ACTIVE';
    await manager.getRepository(BillingAccount).save(account);
    return {
      invoice,
      subscription,
      previousPlan: currentSubscription?.plan
        ? { id: currentSubscription.plan.id, name: currentSubscription.plan.name }
        : null,
      newPlan: { id: price.plan.id, name: price.plan.name },
      activated: true,
      remainingMinor: 0,
    };
  }

  private async snapshotInvoiceCustomer(manager: EntityManager, accountId: string) {
    const [snapshot] = await manager.query<Array<Record<string, unknown>>>(
      `SELECT a.legal_name,a.billing_email,a.tax_id,a.country_code,t.name tenant_name,t.slug tenant_slug,
       t.address_line,t.city,t.state,t.country,t.postal_code,t.phone,t.public_email
       FROM billing_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.id=$1::uuid`,
      [accountId],
    );
    return snapshot ?? {};
  }

  private assertCouponAvailable(coupon: BillingCoupon | null, currency: string) {
    const now = new Date();
    if (!coupon?.is_active || coupon.currency !== currency)
      throw new BadRequestException('Cupón no válido.');
    if (coupon.valid_from && coupon.valid_from > now)
      throw new BadRequestException('El cupón todavía no está vigente.');
    if (coupon.valid_until && coupon.valid_until < now)
      throw new BadRequestException('El cupón ha vencido.');
    if (coupon.max_redemptions !== null && coupon.redemption_count >= coupon.max_redemptions)
      throw new BadRequestException('El cupón agotó sus usos disponibles.');
  }

  private async tryPersistInvoicePdf(invoiceId: string, tenantId: string) {
    try {
      await this.downloadInvoicePdf(invoiceId, {
        sub: 'system',
        role: 'SUPER_ADMIN',
        tenant_id: tenantId,
      });
    } catch {
      // El pago y la activación no se revierten por una indisponibilidad temporal de S3.
      // El endpoint de descarga reintenta la generación de forma idempotente.
    }
  }

  async manageSubscription(tenantId: string, dto: ManageSubscriptionDto, actorUserId: string) {
    const context = await this.getTenantBilling(tenantId, true);
    const subscription = context.subscription;
    if (!subscription) throw new NotFoundException('El negocio no tiene una suscripción.');
    if (dto.action === 'CREATE_RENEWAL_INVOICE') {
      if (!subscription.plan_price_id || !subscription.plan_price) {
        throw new BadRequestException('El trial no genera facturas de renovación.');
      }
      return this.requestPlan(
        tenantId,
        {
          plan_price_id: subscription.plan_price_id,
          interval: subscription.plan_price.interval,
        },
        actorUserId,
      );
    }
    const reason = dto.reason.trim();
    const result = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM billing_accounts WHERE tenant_id=$1::uuid FOR UPDATE', [
        tenantId,
      ]);
      const repository = manager.getRepository(BillingSubscription);
      const locked = await repository.findOne({
        where: { billing_account_id: context.account.id },
        order: { created_at: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) throw new NotFoundException('Suscripción no encontrada.');
      if (dto.action === 'CANCEL_AT_PERIOD_END') locked.cancel_at_period_end = true;
      if (dto.action === 'CANCEL_NOW') {
        locked.status = 'CANCELED';
        locked.canceled_at = new Date();
        await manager
          .getRepository(BillingAccount)
          .update({ id: locked.billing_account_id }, { status: 'CANCELLED' });
      }
      if (dto.action === 'EXTEND') {
        if (locked.status === 'CANCELED')
          throw new BadRequestException(
            'Una suscripción cancelada requiere asignar o contratar un plan para reactivarse.',
          );
        if (!dto.days) throw new BadRequestException('Indica los días de extensión.');
        const end = new Date(Math.max(Date.now(), locked.current_period_end.getTime()));
        end.setUTCDate(end.getUTCDate() + dto.days);
        locked.current_period_end = end;
        if (locked.trial_end_at) locked.trial_end_at = end;
        locked.grace_end_at = null;
        await manager
          .getRepository(BillingAccount)
          .update(
            { id: locked.billing_account_id },
            { status: locked.trial_end_at ? 'TRIAL' : 'ACTIVE' },
          );
        if (['EXPIRED', 'GRACE', 'PAST_DUE'].includes(locked.status)) {
          locked.status = locked.trial_end_at ? 'TRIALING' : 'ACTIVE';
        }
      }
      if (dto.action === 'CANCEL_NOW' || dto.action === 'CANCEL_AT_PERIOD_END') {
        locked.pending_plan_id = null;
        locked.pending_plan_price_id = null;
        locked.pending_terms = null;
        locked.pending_change_at = null;
        locked.pending_change_reason = null;
        locked.pending_change_by_user_id = null;
      }
      locked.assignment_reason =
        `${locked.assignment_reason ?? ''}\n[${new Date().toISOString()}] ${dto.action}: ${reason} (actor ${actorUserId})`.trim();
      const result = await repository.save(locked);
      await this.recordEvent(
        tenantId,
        context.account.id,
        `SUBSCRIPTION_${dto.action}`,
        `Operación administrativa ${dto.action}: ${reason}`,
        actorUserId,
        result.id,
        null,
        { days: dto.days ?? null },
        manager,
      );
      return result;
    });

    if (dto.action === 'CANCEL_NOW' || dto.action === 'CANCEL_AT_PERIOD_END') {
      await this.queueBillingMessage(
        tenantId,
        context.account.id,
        `subscription-${dto.action.toLowerCase()}-${result.id}`,
        'SUBSCRIPTION_CANCELLATION',
        'Bukky: cambio en tu suscripción',
        dto.action === 'CANCEL_NOW'
          ? 'La suscripción fue cancelada con efecto inmediato.'
          : `La suscripción quedará cancelada al finalizar el periodo el ${result.current_period_end.toLocaleDateString('es-VE')}.`,
      );
    }
    return result;
  }

  async assertWithinLimit(tenantId: string, metric: keyof BillingPlan['limits']) {
    const context = await this.getTenantBilling(tenantId);
    const subscription = context.subscription;
    if (!subscription || !context.usage)
      throw new BadRequestException('El negocio no tiene un plan activo.');
    if (!hasCommercialCoverage(effectiveSubscriptionStatus(subscription)))
      throw new BadRequestException('La suscripción no permite nuevas operaciones.');
    const limit = subscription.limits_snapshot[metric];
    const used = context.usage[metric];
    if (used >= limit)
      throw new BadRequestException(`Alcanzaste el límite del plan para ${metric}.`);
  }

  async assertFeature(tenantId: string, feature: keyof BillingPlan['features']) {
    if (feature === 'mfa') return;
    const entitlement = await this.getEntitlements(tenantId);
    if (!entitlement.available && !['advanced_reports', 'excel_exports'].includes(feature)) {
      throw new BadRequestException('El negocio no tiene una suscripción disponible.');
    }
    if (!entitlement.features[feature]) {
      throw new BadRequestException('Esta funcionalidad no está incluida en el plan actual.');
    }
  }

  async getEntitlements(tenantId: string) {
    const subscription = await this.subscriptions
      .createQueryBuilder('subscription')
      .innerJoin(BillingAccount, 'account', 'account.id = subscription.billing_account_id')
      .where('account.tenant_id = :tenantId', { tenantId })
      .orderBy(
        `CASE WHEN subscription.status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE') THEN 0 ELSE 1 END`,
        'ASC',
      )
      .addOrderBy('subscription.created_at', 'DESC')
      .getOne();
    const status = effectiveSubscriptionStatus(subscription);
    return {
      available: hasCommercialCoverage(status),
      status,
      limits: subscription?.limits_snapshot ?? null,
      features: (subscription?.features_snapshot ?? {}) as Partial<BillingPlan['features']>,
    };
  }

  async getAccessPolicy(tenantId: string) {
    const entitlement = await this.getEntitlements(tenantId);
    const [tenant] = await this.dataSource.query<Array<{ is_active: boolean }>>(
      'SELECT is_active FROM tenants WHERE id=$1::uuid',
      [tenantId],
    );
    const active = tenant?.is_active === true;
    return {
      mode: !active ? 'DISABLED' : entitlement.available ? 'FULL' : 'LIMITED',
      status: entitlement.status,
      can_read: active,
      can_configure: active && entitlement.available,
      can_create_bookings: active && entitlement.available,
      can_manage_existing_bookings: active,
      can_manage_security: active,
      can_manage_billing: active,
    };
  }

  async assertPublicBookingAccess(tenantId: string) {
    const policy = await this.getAccessPolicy(tenantId);
    if (!policy.can_create_bookings)
      throw new ForbiddenException({
        code: 'PUBLIC_BOOKING_UNAVAILABLE',
        message:
          'Este negocio no está recibiendo nuevas reservas en este momento. Si ya tienes una cita, utiliza su enlace de gestión o contacta con el negocio.',
      });
  }

  private async getUsage(tenantId: string, subscription: BillingSubscription) {
    const window = consumptionWindow(
      subscription.current_period_start,
      subscription.current_period_end,
    );
    const [row] = await this.dataSource.query<Array<Record<string, string>>>(
      `SELECT
        (SELECT count(*) FROM users WHERE tenant_id=$1::uuid AND role='TENANT_ADMIN' AND is_active=true) active_admins,
        (SELECT count(*) FROM employees WHERE tenant_id=$1::uuid AND is_active=true) active_employees,
        (SELECT count(*) FROM services WHERE tenant_id=$1::uuid AND is_active=true) active_services,
        (SELECT count(*) FROM bookings WHERE tenant_id=$1::uuid AND created_at >= $2 AND created_at < $3 AND status <> 'CANCELLED') monthly_bookings,
        (SELECT count(*) FROM locations WHERE tenant_id=$1::uuid AND is_active=true) locations`,
      [tenantId, window.start, window.end],
    );
    return {
      active_admins: Number(row?.active_admins ?? 0),
      active_employees: Number(row?.active_employees ?? 0),
      active_services: Number(row?.active_services ?? 0),
      monthly_bookings: Number(row?.monthly_bookings ?? 0),
      locations: Number(row?.locations ?? 0),
    };
  }

  private validateLimits(limits: BillingPlan['limits']): BillingPlan['limits'] {
    const keys: Array<keyof BillingPlan['limits']> = [
      'active_admins',
      'active_employees',
      'active_services',
      'monthly_bookings',
      'locations',
    ];
    for (const key of keys) {
      if (!Number.isInteger(limits[key]) || limits[key] < 1) {
        throw new BadRequestException(`El límite ${key} debe ser un entero mayor a cero.`);
      }
    }
    return limits;
  }

  private async activatePendingChange(tenantId: string, subscription: BillingSubscription) {
    if (!subscription.pending_plan_id) return;
    const plan = await this.plans.findOneBy({ id: subscription.pending_plan_id });
    if (!plan) throw new NotFoundException('El plan programado ya no existe.');
    let interval: 'MONTH' | 'YEAR' | undefined;
    if (subscription.pending_plan_price_id) {
      const price = await this.prices.findOneBy({ id: subscription.pending_plan_price_id });
      interval = price?.interval;
    }
    await this.assignPlan(
      tenantId,
      {
        plan_id: plan.id,
        interval,
        reason: subscription.pending_change_reason ?? 'Cambio programado por administración',
      },
      subscription.pending_change_by_user_id,
      {
        priceId: subscription.pending_plan_price_id,
        limits: subscription.pending_terms?.limits ?? plan.limits,
        features: subscription.pending_terms?.features ?? plan.features,
      },
    );
  }

  private async queueLifecycleNotifications(tenantId: string, now: Date) {
    if (!this.billingNotifications) return;
    const context = await this.getTenantBilling(tenantId, true);
    const subscription = context.subscription;
    if (!subscription) return;
    const [recipient] = await this.dataSource.query<
      Array<{ email: string | null; name: string | null }>
    >(
      `SELECT COALESCE(ba.billing_email,t.public_email,u.email) email,
              COALESCE(ba.legal_name,t.name,u.name) name
       FROM billing_accounts ba JOIN tenants t ON t.id=ba.tenant_id
       LEFT JOIN LATERAL (SELECT email,name FROM users WHERE tenant_id=t.id AND role='TENANT_ADMIN' AND is_active=true ORDER BY created_at LIMIT 1) u ON true
       WHERE t.id=$1::uuid`,
      [tenantId],
    );
    if (!recipient?.email) return;
    const daysLeft = Math.ceil(
      (new Date(subscription.current_period_end).getTime() - now.getTime()) / 86400000,
    );
    const notices: Array<{ key: string; type: string; subject: string; message: string }> = [];
    if (subscription.status === 'TRIALING' && [15, 7, 3, 0].includes(daysLeft)) {
      notices.push({
        key: `trial-${subscription.id}-${daysLeft}`,
        type: 'TRIAL_EXPIRING',
        subject: `Tu trial de Bukky ${daysLeft <= 0 ? 'ha vencido' : `vence en ${daysLeft} días`}`,
        message:
          daysLeft <= 0
            ? 'Tu periodo de prueba ha finalizado.'
            : `Tu periodo de prueba finaliza en ${daysLeft} días.`,
      });
    }
    if (subscription.status === 'GRACE') {
      notices.push({
        key: `subscription-grace-${subscription.id}`,
        type: 'SUBSCRIPTION_GRACE',
        subject: 'Bukky: tu suscripción está en periodo de gracia',
        message: `El periodo contratado venció. Mantendremos el acceso hasta el ${subscription.grace_end_at?.toLocaleDateString('es-VE') ?? 'fin del periodo de gracia'} mientras coordinamos la renovación manual.`,
      });
    }
    if (subscription.status === 'EXPIRED') {
      notices.push({
        key: `subscription-expired-${subscription.id}`,
        type: 'SUBSCRIPTION_EXPIRED',
        subject: 'Bukky: suscripción vencida',
        message:
          'La suscripción y su periodo de gracia finalizaron. Contacta al equipo comercial para reactivarla.',
      });
    }
    if (context.usage) {
      const individual = context.tenant?.operating_model === 'SOLO_PROVIDER';
      for (const metric of [
        'active_admins',
        'active_employees',
        'active_services',
        'monthly_bookings',
      ] as const) {
        const limit = subscription.limits_snapshot[metric];
        const used = context.usage[metric];
        if (individual && !exceedsIndividualBaseline(metric, limit)) continue;
        const threshold = used >= limit ? 100 : used >= limit * 0.8 ? 80 : 0;
        if (threshold)
          notices.push({
            key: `usage-${subscription.id}-${metric}-${threshold}-${subscription.current_period_start.toISOString()}`,
            type: 'USAGE_THRESHOLD',
            subject: `Bukky: consumo al ${threshold}%`,
            message: `El uso de ${metric} está en ${used} de ${limit}.`,
          });
      }
    }
    for (const notice of notices) {
      const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto"><h1 style="color:#7c3aed">Bukky</h1><h2>${notice.subject}</h2><p>${notice.message}</p><p>Ingresa a Bukky para revisar tu plan y consumo.</p><small>Notificación administrativa de Bukky.</small></div>`;
      try {
        await this.billingNotifications.save(
          this.billingNotifications.create({
            idempotency_key: notice.key,
            tenant_id: tenantId,
            billing_account_id: context.account.id,
            type: notice.type,
            recipient_email: recipient.email,
            recipient_name: recipient.name,
            subject: notice.subject,
            html,
            text: `${notice.subject}\n\n${notice.message}`,
            status: 'PENDING',
            attempts: 0,
            next_attempt_at: now,
            sent_at: null,
            last_error: null,
          }),
        );
      } catch (error) {
        const code =
          (error as { code?: string; driverError?: { code?: string } })?.code ??
          (error as { driverError?: { code?: string } })?.driverError?.code;
        if (code !== '23505') throw error;
      }
    }
  }

  private async recordEvent(
    tenantId: string,
    accountId: string,
    type: string,
    message: string,
    actorUserId: string | null,
    subscriptionId: string | null = null,
    invoiceId: string | null = null,
    metadata: Record<string, unknown> = {},
    manager?: EntityManager,
  ) {
    const events = manager?.getRepository(BillingEvent) ?? this.events;
    let billingEventId: string | null = null;
    if (events) {
      const savedEvent = await events.save(
        events.create({
          tenant_id: tenantId,
          billing_account_id: accountId,
          subscription_id: subscriptionId,
          invoice_id: invoiceId,
          actor_user_id: actorUserId,
          type,
          message,
          metadata,
        }),
      );
      billingEventId = savedEvent?.id ?? null;
    }
    if (this.auditService) {
      await this.auditService.log(
        {
          actor_user_id: actorUserId,
          tenant_id: tenantId,
          action: type,
          message,
          entity: invoiceId
            ? 'billing_invoice'
            : subscriptionId
              ? 'billing_subscription'
              : 'billing_account',
          entity_id: invoiceId ?? subscriptionId ?? accountId,
          metadata: {
            ...metadata,
            billing_account_id: accountId,
            subscription_id: subscriptionId,
            invoice_id: invoiceId,
            billing_event_id: billingEventId,
          },
        },
        manager,
      );
    }
  }

  private async queueBillingMessage(
    tenantId: string,
    accountId: string,
    idempotencyKey: string,
    type: string,
    subject: string,
    message: string,
  ) {
    if (!this.billingNotifications) return;
    const [recipient] = await this.dataSource.query<
      Array<{ email: string | null; name: string | null }>
    >(
      `SELECT COALESCE(ba.billing_email,t.public_email,u.email) email,
              COALESCE(ba.legal_name,t.name,u.name) name
       FROM billing_accounts ba JOIN tenants t ON t.id=ba.tenant_id
       LEFT JOIN LATERAL (SELECT email,name FROM users WHERE tenant_id=t.id AND role='TENANT_ADMIN' AND is_active=true ORDER BY created_at LIMIT 1) u ON true
       WHERE ba.id=$1::uuid AND t.id=$2::uuid`,
      [accountId, tenantId],
    );
    if (!recipient?.email) return;
    try {
      await this.billingNotifications.save(
        this.billingNotifications.create({
          idempotency_key: idempotencyKey,
          tenant_id: tenantId,
          billing_account_id: accountId,
          type,
          recipient_email: recipient.email,
          recipient_name: recipient.name,
          subject,
          html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto"><h1 style="color:#7c3aed">Bukky</h1><h2>${subject}</h2><p>${message}</p><p>Ingresa a Bukky para revisar los detalles.</p><small>Notificación comercial automática de Bukky.</small></div>`,
          text: `${subject}\n\n${message}`,
          status: 'PENDING',
          attempts: 0,
          next_attempt_at: new Date(),
          sent_at: null,
          last_error: null,
        }),
      );
    } catch (error) {
      const code =
        (error as { code?: string; driverError?: { code?: string } })?.code ??
        (error as { driverError?: { code?: string } })?.driverError?.code;
      if (code !== '23505') throw error;
    }
  }

  private async queuePlanChangeRequest(input: {
    tenantId: string;
    accountId: string;
    tenantName: string;
    requesterName: string;
    requesterEmail: string;
    currentPlanName: string;
    requestedPlanName: string;
    priceId: string;
    interval: 'MONTH' | 'YEAR';
    amountMinor: number;
    currency: string;
    requestKind: 'UPGRADE' | 'PLAN_CHANGE';
  }) {
    if (!this.billingNotifications) return;
    const admins = await this.dataSource.query<Array<{ id: string; name: string; email: string }>>(
      `SELECT id,name,email FROM users WHERE role='SUPER_ADMIN' AND is_active=true ORDER BY created_at`,
    );
    const day = new Date().toISOString().slice(0, 10);
    for (const admin of admins) {
      const subject = `Solicitud de ${input.requestKind === 'UPGRADE' ? 'upgrade' : 'cambio de plan'} · ${input.tenantName}`;
      const message = `${input.requesterName} (${input.requesterEmail}) solicitó ${input.requestKind === 'UPGRADE' ? 'un upgrade' : 'cambiar'} de ${input.currentPlanName} a ${input.requestedPlanName} (${input.interval === 'YEAR' ? 'anual' : 'mensual'}, ${input.currency} ${(input.amountMinor / 100).toFixed(2)}).`;
      const safeSubject = this.escapeHtml(subject);
      const safeMessage = this.escapeHtml(message);
      try {
        await this.billingNotifications.save(
          this.billingNotifications.create({
            idempotency_key: `plan-change-request-${input.tenantId}-${input.priceId}-${admin.id}-${day}`,
            tenant_id: input.tenantId,
            billing_account_id: input.accountId,
            type: 'PLAN_CHANGE_REQUESTED',
            recipient_email: admin.email,
            recipient_name: admin.name,
            subject,
            html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto"><h1 style="color:#7c3aed">Bukky</h1><h2>${safeSubject}</h2><p>${safeMessage}</p><p>Abre la ficha del negocio en Bukky para coordinar el pago y aplicar el cambio.</p></div>`,
            text: `${subject}\n\n${message}\n\nAbre la ficha del negocio en Bukky para gestionar la solicitud.`,
            status: 'PENDING',
            attempts: 0,
            next_attempt_at: new Date(),
            sent_at: null,
            last_error: null,
          }),
        );
      } catch (error) {
        const code =
          (error as { code?: string; driverError?: { code?: string } })?.code ??
          (error as { driverError?: { code?: string } })?.driverError?.code;
        if (code !== '23505') throw error;
      }
    }
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>'"]/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
      };
      return entities[character];
    });
  }

  private validateFeatures(features: BillingPlan['features']): BillingPlan['features'] {
    for (const key of ['excel_exports', 'advanced_reports', 'full_branding', 'mfa'] as const) {
      if (typeof features[key] !== 'boolean') {
        throw new BadRequestException(`La funcionalidad ${key} debe ser booleana.`);
      }
    }
    if (!Number.isInteger(features.audit_history_days) || features.audit_history_days < 1) {
      throw new BadRequestException('Los días de auditoría deben ser un entero mayor a cero.');
    }
    return features;
  }

  private async listPlanWithPrices(planId: string, manager: EntityManager) {
    const plan = await manager.getRepository(BillingPlan).findOneByOrFail({ id: planId });
    const prices = await manager.getRepository(BillingPlanPrice).find({
      where: { plan_id: planId, is_active: true },
      order: { interval: 'ASC' },
    });
    return { ...plan, prices };
  }

  private async refreshLifecycle(accountId: string) {
    await this.dataSource.transaction(async (manager) => {
      const account = await manager
        .getRepository(BillingAccount)
        .findOne({ where: { id: accountId }, lock: { mode: 'pessimistic_write' } });
      if (!account) return;
      const subscription = await manager.getRepository(BillingSubscription).findOne({
        where: { billing_account_id: accountId },
        order: { created_at: 'DESC' },
      });
      const status = effectiveSubscriptionStatus(subscription);
      if (!subscription || status === 'SCHEDULED') return;
      const accountStatus =
        status === 'TRIALING'
          ? 'TRIAL'
          : status === 'ACTIVE'
            ? 'ACTIVE'
            : status === 'GRACE'
              ? 'PAST_DUE'
              : status === 'CANCELED'
                ? 'CANCELLED'
                : 'SUSPENDED';
      if (subscription.status !== status) {
        subscription.status = status as BillingSubscription['status'];
        if (status === 'GRACE' || status === 'EXPIRED')
          subscription.grace_end_at ??= new Date(
            subscription.current_period_end.getTime() + 7 * 86400000,
          );
        if (status === 'CANCELED') subscription.canceled_at ??= new Date();
        await manager.save(subscription);
      }
      if (account.status !== accountStatus) {
        account.status = accountStatus;
        await manager.save(account);
      }
    });
  }
}
