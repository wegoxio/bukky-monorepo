import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { S3StorageService } from '../tenant-settings/services/s3-storage.service';
import { TenantSettingsService } from '../tenant-settings/tenant-settings.service';
import { Tenant } from '../tenant/entities/tenant.entity';
import { Repository } from 'typeorm';
import { Location } from '../locations/entities/location.entity';
import { buildBookingLifecycleEmail } from './templates/booking-email.template';
import { buildBookingCalendarAttachment } from './templates/booking-calendar.ics';
import {
  buildPasswordResetEmail,
  buildTenantAdminInvitationEmail,
} from './templates/account-access-email.template';
import type {
  BookingNotificationAudience,
  BookingNotificationBusinessContext,
  BookingNotificationEvent,
  BookingNotificationPayload,
  MailRecipient,
} from './notifications.types';
import { EMAIL_PROVIDER, type EmailProvider } from './providers/email-provider.interface';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Tenant)
    private readonly tenantsRepository: Repository<Tenant>,
    @InjectRepository(Location)
    private readonly locationsRepository: Repository<Location>,
    @Inject(forwardRef(() => TenantSettingsService))
    private readonly tenantSettingsService: TenantSettingsService,
    @Inject(forwardRef(() => S3StorageService))
    private readonly s3StorageService: S3StorageService,
    private readonly configService: ConfigService,
    @Inject(EMAIL_PROVIDER)
    private readonly emailProvider: EmailProvider,
  ) {}

  async sendSystemEmail(input: {
    to: MailRecipient;
    subject: string;
    html: string;
    text: string;
    idempotencyKey: string;
  }): Promise<void> {
    if (!this.configService.get<boolean>('MAIL_ENABLED', false)) {
      this.logger.debug(`Skipping system email ${input.idempotencyKey}: MAIL_ENABLED=false`);
      return;
    }
    await this.emailProvider.send({
      ...input,
      fromName: 'Bukky',
      replyTo: this.configService.get<string>('MAIL_REPLY_TO_EMAIL') ?? null,
    });
  }

  async sendBookingLifecycleNotifications(
    booking: Booking,
    event: Extract<
      BookingNotificationEvent,
      | 'BOOKING_CREATED'
      | 'BOOKING_CONFIRMED'
      | 'BOOKING_RESCHEDULED'
      | 'BOOKING_COMPLETED'
      | 'BOOKING_CANCELLED'
    >,
    options: { managementToken?: string | null } = {},
  ): Promise<void> {
    if (!this.configService.get<boolean>('MAIL_ENABLED', false)) {
      this.logger.debug(
        `Skipping booking notification ${event} for booking ${booking.id}: MAIL_ENABLED=false`,
      );
      return;
    }

    try {
      const context = await this.buildBookingNotificationContext(booking);

      const deliveries: Array<{
        audience: BookingNotificationAudience;
        recipient: MailRecipient;
      }> = [];

      const employeeRecipient = this.toRecipient(
        context.payload.employeeEmail,
        context.payload.employeeName,
      );
      if (employeeRecipient) {
        deliveries.push({
          audience: 'EMPLOYEE',
          recipient: employeeRecipient,
        });
      }

      const customerRecipient = this.toRecipient(
        context.payload.customerEmail,
        context.payload.customerName,
      );
      if (customerRecipient) {
        deliveries.push({
          audience: 'CUSTOMER',
          recipient: customerRecipient,
        });
      }

      deliveries.sort(
        (a, b) => Number(b.audience === 'CUSTOMER') - Number(a.audience === 'CUSTOMER'),
      );
      const dedupedDeliveries = deliveries.filter(
        (delivery, index, list) =>
          list.findIndex(
            (candidate) =>
              candidate.recipient.email.toLowerCase() === delivery.recipient.email.toLowerCase(),
          ) === index,
      );

      if (dedupedDeliveries.length === 0) {
        this.logger.warn(
          `No valid recipients for booking notification ${event}. booking_id=${booking.id} tenant_id=${booking.tenant_id} source=${booking.source}`,
        );
        return;
      }

      const employeeRecipientsCount = dedupedDeliveries.filter(
        (delivery) => delivery.audience === 'EMPLOYEE',
      ).length;
      const customerRecipientsCount = dedupedDeliveries.filter(
        (delivery) => delivery.audience === 'CUSTOMER',
      ).length;

      this.logger.debug(
        `Dispatching booking notification ${event} for booking ${booking.id}. recipients=${dedupedDeliveries.length} employees=${employeeRecipientsCount} customers=${customerRecipientsCount}`,
      );

      const results = await Promise.allSettled(
        dedupedDeliveries.map((delivery) =>
          this.sendBookingEmailToRecipient({
            event,
            audience: delivery.audience,
            recipient: delivery.recipient,
            business: context.business,
            booking: context.payload,
            appPublicUrl: context.appPublicUrl,
            assetBaseUrl: context.assetBaseUrl,
            managementUrl:
              delivery.audience === 'CUSTOMER' && options.managementToken
                ? this.buildBookingManagementUrl(context.appPublicUrl, options.managementToken)
                : null,
            idempotencyKey: this.buildBookingIdempotencyKey(
              event,
              event === 'BOOKING_RESCHEDULED'
                ? `${booking.id}:${booking.start_at_utc.toISOString()}`
                : booking.id,
              delivery.audience,
              delivery.recipient.email,
            ),
          }),
        ),
      );

      const failures = results.filter((result) => result.status === 'rejected');
      if (failures.length > 0) {
        results.forEach((failure, index) => {
          if (failure.status !== 'rejected') return;
          const reason: unknown = failure.status === 'rejected' ? failure.reason : 'Unknown error';
          const recipient = dedupedDeliveries[index];
          this.logger.error(
            `Failed to deliver booking notification ${event} for booking ${booking.id} to ${recipient?.audience ?? 'UNKNOWN'} (${recipient ? this.maskEmail(recipient.recipient.email) : 'unknown'}): ${String(reason)}`,
          );
        });
      } else {
        this.logger.debug(
          `Booking notification ${event} delivered for booking ${booking.id}. sent=${dedupedDeliveries.length}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Unable to process booking notifications ${event} for booking ${booking.id}: ${String(error)}`,
      );
    }
  }

  async sendBookingReminderNotification(input: {
    booking: Booking;
    reminderId: string;
    audience: Extract<BookingNotificationAudience, 'CUSTOMER' | 'EMPLOYEE'>;
    recipient: MailRecipient;
  }): Promise<void> {
    if (!this.configService.get<boolean>('MAIL_ENABLED', false)) {
      return;
    }

    try {
      const context = await this.buildBookingNotificationContext(input.booking);

      await this.sendBookingEmailToRecipient({
        event: 'BOOKING_REMINDER_DAY_BEFORE',
        audience: input.audience,
        recipient: input.recipient,
        business: context.business,
        booking: context.payload,
        appPublicUrl: context.appPublicUrl,
        assetBaseUrl: context.assetBaseUrl,
        idempotencyKey: this.buildReminderIdempotencyKey(
          input.reminderId,
          input.audience,
          input.recipient.email,
        ),
      });
    } catch (error) {
      this.logger.error(`Unable to deliver booking reminder ${input.reminderId}: ${String(error)}`);
      throw error;
    }
  }

  async sendTenantAdminInvitationEmail(input: {
    email: string;
    name: string;
    tenantId: string;
    tenantName: string;
    setupUrl: string;
    expiresAt: Date;
    idempotencyKey: string;
  }): Promise<void> {
    const appPublicUrl = this.getAppPublicUrl();
    const assetBaseUrl = this.resolveMailAssetBaseUrl(appPublicUrl);
    const brandLogoUrl = this.resolveMailBrandLogoUrl(appPublicUrl);
    const business = await this.buildAccessEmailBusinessContext(input.tenantId);

    const rendered = buildTenantAdminInvitationEmail({
      tenantName: input.tenantName,
      setupUrl: input.setupUrl,
      expiresAt: input.expiresAt,
      appPublicUrl,
      assetBaseUrl,
      brandLogoUrl,
      business,
    });

    await this.sendTransactionalAccessEmail({
      to: {
        email: input.email,
        name: input.name,
      },
      fromName: input.tenantName,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: input.idempotencyKey,
      fallbackUrl: input.setupUrl,
    });
  }

  async sendPasswordResetEmail(input: {
    email: string;
    name: string;
    tenantId?: string | null;
    businessName: string;
    resetUrl: string;
    expiresAt: Date;
    idempotencyKey: string;
  }): Promise<void> {
    const appPublicUrl = this.getAppPublicUrl();
    const assetBaseUrl = this.resolveMailAssetBaseUrl(appPublicUrl);
    const brandLogoUrl = this.resolveMailBrandLogoUrl(appPublicUrl);
    const business = await this.buildAccessEmailBusinessContext(input.tenantId ?? null);

    const rendered = buildPasswordResetEmail({
      businessName: input.businessName,
      resetUrl: input.resetUrl,
      expiresAt: input.expiresAt,
      appPublicUrl,
      assetBaseUrl,
      brandLogoUrl,
      business,
    });

    await this.sendTransactionalAccessEmail({
      to: {
        email: input.email,
        name: input.name,
      },
      fromName: input.businessName,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: input.idempotencyKey,
      fallbackUrl: input.resetUrl,
    });
  }

  private async buildBookingNotificationContext(booking: Booking): Promise<{
    appPublicUrl: string;
    assetBaseUrl: string;
    business: BookingNotificationBusinessContext;
    payload: BookingNotificationPayload;
  }> {
    const appPublicUrl = this.getAppPublicUrl();

    const [tenant, settings, location] = await Promise.all([
      this.tenantsRepository.findOne({
        where: { id: booking.tenant_id },
      }),
      this.tenantSettingsService.findByTenantId(booking.tenant_id),
      booking.location_id
        ? this.locationsRepository.findOneBy({
            id: booking.location_id,
            tenant_id: booking.tenant_id,
          })
        : null,
    ]);

    if (!tenant) {
      throw new Error(`Tenant not found for booking ${booking.id}`);
    }

    return {
      appPublicUrl,
      assetBaseUrl: this.resolveMailAssetBaseUrl(appPublicUrl),
      business: {
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
        publicEmail: tenant.public_email,
        phone: location?.phone ?? tenant.phone,
        addressLine: location?.address_line ?? tenant.address_line,
        city: location?.city ?? tenant.city,
        state: location?.state ?? tenant.state,
        country: location?.country ?? tenant.country,
        postalCode: location?.postal_code ?? tenant.postal_code,
        settingsUpdatedAt: settings.updated_at.toISOString(),
        logoKey: settings.logo_key,
        branding: settings.branding,
        theme: settings.theme,
      },
      payload: this.buildBookingNotificationPayload(booking, location),
    };
  }

  private buildBookingNotificationPayload(
    booking: Booking,
    location: Location | null,
  ): BookingNotificationPayload {
    return {
      locationName: location?.name ?? null,
      locationArrivalInstructions: location?.arrival_instructions ?? null,
      bookingId: booking.id,
      updatedAt: booking.updated_at,
      status: booking.status as BookingNotificationPayload['status'],
      customerName: booking.customer_name,
      customerEmail: booking.customer_email,
      customerPhone: booking.customer_phone,
      employeeName: booking.employee?.name ?? 'Profesional',
      employeeEmail: booking.employee?.email ?? '',
      employeeTimezone: booking.employee?.schedule_timezone ?? 'UTC',
      startAtUtc: booking.start_at_utc,
      endAtUtc: booking.end_at_utc,
      durationMinutes: booking.total_duration_minutes,
      payment: booking.payment_snapshot,
      totalPrice: booking.total_price,
      currency: booking.currency,
      source: booking.source,
      notes: booking.notes,
      cancellationReason: booking.cancellation_reason,
      services: booking.items.map((item) => ({
        name: item.service_name_snapshot,
        durationMinutes:
          item.duration_minutes_snapshot +
          item.buffer_before_minutes_snapshot +
          item.buffer_after_minutes_snapshot,
        price: item.price_snapshot,
        currency: item.currency_snapshot,
        instructions: item.instructions_snapshot,
      })),
    };
  }

  private async buildAccessEmailBusinessContext(
    tenantId: string | null,
  ): Promise<BookingNotificationBusinessContext | null> {
    if (!tenantId) {
      return null;
    }

    const [tenant, settings] = await Promise.all([
      this.tenantsRepository.findOne({
        where: { id: tenantId },
      }),
      this.tenantSettingsService.findByTenantId(tenantId),
    ]);

    if (!tenant) {
      return null;
    }

    return {
      tenantId: tenant.id,
      tenantName: tenant.name,
      tenantSlug: tenant.slug,
      publicEmail: tenant.public_email,
      phone: tenant.phone,
      addressLine: tenant.address_line,
      city: tenant.city,
      state: tenant.state,
      country: tenant.country,
      postalCode: tenant.postal_code,
      settingsUpdatedAt: settings.updated_at.toISOString(),
      logoKey: settings.logo_key,
      branding: settings.branding,
      theme: settings.theme,
    };
  }

  private getAppPublicUrl(): string {
    const appPublicUrl = this.configService.get<string>('APP_PUBLIC_URL');
    if (!appPublicUrl) {
      throw new Error('APP_PUBLIC_URL is not configured');
    }

    return appPublicUrl;
  }

  private async sendBookingEmailToRecipient(input: {
    event: BookingNotificationEvent;
    audience: BookingNotificationAudience;
    recipient: MailRecipient;
    business: BookingNotificationBusinessContext;
    booking: BookingNotificationPayload;
    appPublicUrl: string;
    assetBaseUrl: string;
    managementUrl?: string | null;
    idempotencyKey: string;
  }): Promise<void> {
    const rendered = buildBookingLifecycleEmail({
      event: input.event,
      audience: input.audience,
      business: input.business,
      booking: input.booking,
      appPublicUrl: input.appPublicUrl,
      assetBaseUrl: input.assetBaseUrl,
      managementUrl: input.managementUrl,
    });
    const calendarAttachment = buildBookingCalendarAttachment({
      event: input.event,
      recipient: input.recipient,
      business: input.business,
      booking: input.booking,
    });

    const replyTo = this.configService.get<string>('MAIL_REPLY_TO_EMAIL') ?? null;

    await this.emailProvider.send({
      to: input.recipient,
      fromName: input.business.branding.appName || input.business.tenantName,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      attachments: calendarAttachment ? [calendarAttachment] : undefined,
      replyTo,
      idempotencyKey: input.idempotencyKey,
    });
  }

  private buildBookingIdempotencyKey(
    event: BookingNotificationEvent,
    bookingId: string,
    audience: BookingNotificationAudience,
    email: string,
  ): string {
    const normalizedEmail = email
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9@._-]/g, '');

    return `booking/${event.toLowerCase()}/${bookingId}/${audience.toLowerCase()}/${normalizedEmail}`.slice(
      0,
      256,
    );
  }

  private buildReminderIdempotencyKey(
    reminderId: string,
    audience: Extract<BookingNotificationAudience, 'CUSTOMER' | 'EMPLOYEE'>,
    email: string,
  ): string {
    const normalizedEmail = email
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9@._-]/g, '');

    return `booking/reminder/${reminderId}/${audience.toLowerCase()}/${normalizedEmail}`.slice(
      0,
      256,
    );
  }

  private buildBookingManagementUrl(appPublicUrl: string, token: string): string {
    return new URL(
      `/bookings/manage/${encodeURIComponent(token)}`,
      appPublicUrl.endsWith('/') ? appPublicUrl : `${appPublicUrl}/`,
    ).toString();
  }

  private toRecipient(
    email: string | null | undefined,
    name?: string | null,
  ): MailRecipient | null {
    const normalizedEmail = this.normalizeEmail(email);
    if (!normalizedEmail) {
      return null;
    }

    return {
      email: normalizedEmail,
      name,
    };
  }

  private normalizeEmail(email: string | null | undefined): string | null {
    const normalized = email?.trim().toLowerCase() ?? '';
    if (!normalized) {
      return null;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return null;
    }

    return normalized;
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) {
      return email;
    }

    if (local.length <= 2) {
      return `***@${domain}`;
    }

    return `${local.slice(0, 2)}***@${domain}`;
  }

  private resolveMailAssetBaseUrl(appPublicUrl: string): string {
    const s3PublicBaseUrl = this.s3StorageService.getPublicBaseUrl();
    if (s3PublicBaseUrl) {
      return s3PublicBaseUrl;
    }

    const explicitMailAssetBaseUrl =
      this.configService.get<string>('MAIL_ASSET_BASE_URL')?.trim() || null;
    if (explicitMailAssetBaseUrl) {
      return this.normalizeMailAssetBaseUrl(explicitMailAssetBaseUrl);
    }

    return appPublicUrl.replace(/\/+$/, '');
  }

  private resolveMailBrandLogoUrl(appPublicUrl: string): string {
    const configuredLogoUrl = this.configService.get<string>('MAIL_BRAND_LOGO_URL')?.trim();
    const logoUrl =
      configuredLogoUrl ||
      new URL(
        '/bukky-logo-white.svg',
        appPublicUrl.endsWith('/') ? appPublicUrl : `${appPublicUrl}/`,
      )
        .toString()
        .trim();

    const parsed = new URL(logoUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('MAIL_BRAND_LOGO_URL must use http or https.');
    }

    parsed.hash = '';
    return parsed.toString();
  }

  private normalizeMailAssetBaseUrl(value: string): string {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') {
      throw new Error('MAIL_ASSET_BASE_URL must use https.');
    }

    if (parsed.hostname.toLowerCase().endsWith('.cloudfront.net')) {
      throw new Error(
        'MAIL_ASSET_BASE_URL must point directly to S3. CloudFront URLs are intentionally not allowed for public assets.',
      );
    }

    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    parsed.search = '';
    parsed.hash = '';

    return parsed.toString().replace(/\/+$/, '');
  }

  private async sendTransactionalAccessEmail(input: {
    to: MailRecipient;
    fromName: string;
    subject: string;
    html: string;
    text: string;
    idempotencyKey: string;
    fallbackUrl: string;
  }): Promise<void> {
    if (!this.configService.get<boolean>('MAIL_ENABLED', false)) {
      const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
      if (nodeEnv === 'development' || nodeEnv === 'test') {
        this.logger.warn(
          `MAIL_ENABLED=false. Link temporal para ${input.to.email}: ${input.fallbackUrl}`,
        );
        return;
      }

      throw new Error('MAIL_ENABLED=false');
    }

    const replyTo = this.configService.get<string>('MAIL_REPLY_TO_EMAIL') ?? null;

    await this.emailProvider.send({
      to: input.to,
      fromName: input.fromName,
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo,
      idempotencyKey: input.idempotencyKey,
    });
  }
}
