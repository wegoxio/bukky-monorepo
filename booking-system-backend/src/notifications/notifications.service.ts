import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { S3StorageService } from '../tenant-settings/services/s3-storage.service';
import { normalizeThemeSettings } from '../tenant-settings/tenant-theme.utils';
import { TenantSettingsService } from '../tenant-settings/tenant-settings.service';
import { Tenant } from '../tenant/entities/tenant.entity';
import type { CurrentJwtUser } from '../auth/types';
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
import type {
  EmailPreviewAudience,
  EmailPreviewBookingEvent,
  EmailPreviewQueryDto,
  EmailPreviewTemplate,
} from './dto/email-preview.dto';

export type EmailPreviewResponse = {
  template: EmailPreviewTemplate;
  event: EmailPreviewBookingEvent | null;
  audience: EmailPreviewAudience | null;
  subject: string;
  html: string;
  text: string;
};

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

  async buildEmailPreview(
    dto: EmailPreviewQueryDto,
    currentUser: CurrentJwtUser,
  ): Promise<EmailPreviewResponse> {
    const tenantId = currentUser.tenant_id;
    if (!tenantId) {
      throw new BadRequestException('No hay un negocio asociado para previsualizar el correo.');
    }

    const business = await this.buildAccessEmailBusinessContext(tenantId);
    if (!business) {
      throw new NotFoundException('No encontramos la configuración del negocio.');
    }

    const previewBusiness = this.applyEmailPreviewOverrides(business, dto);
    const template = dto.template ?? 'BOOKING';

    try {
      if (template === 'ACCOUNT_ACCESS') {
        const appPublicUrl = this.resolvePreviewAppPublicUrl();
        const rendered = buildTenantAdminInvitationEmail({
          tenantName: previewBusiness.tenantName,
          setupUrl: this.buildPreviewUrl(appPublicUrl, '/onboarding'),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          appPublicUrl,
          assetBaseUrl: this.resolveMailAssetBaseUrl(appPublicUrl),
          brandLogoUrl: this.resolveMailBrandLogoUrl(appPublicUrl),
          business: previewBusiness,
        });

        return {
          template,
          event: null,
          audience: null,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        };
      }

      const event = dto.event ?? 'BOOKING_CONFIRMED';
      const audience = dto.audience ?? 'CUSTOMER';
      const appPublicUrl = this.resolvePreviewAppPublicUrl();
      const rendered = buildBookingLifecycleEmail({
        event,
        audience,
        business: previewBusiness,
        booking: this.buildEmailPreviewBookingPayload(),
        appPublicUrl,
        assetBaseUrl: this.resolveMailAssetBaseUrl(appPublicUrl),
        managementUrl:
          audience === 'CUSTOMER'
            ? this.buildPreviewUrl(appPublicUrl, '/bookings/manage/vista-previa')
            : null,
      });

      return {
        template,
        event,
        audience,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      };
    } catch (error) {
      this.logger.error(`Unable to build email preview for tenant ${tenantId}: ${String(error)}`);
      throw new InternalServerErrorException('No pudimos generar la vista previa del correo.');
    }
  }

  private applyEmailPreviewOverrides(
    business: BookingNotificationBusinessContext,
    dto: EmailPreviewQueryDto,
  ): BookingNotificationBusinessContext {
    const themeInput: Record<string, string> = { ...business.theme };
    const themeKeys = ['primary', 'secondary', 'tertiary', 'textPrimary', 'textSecondary'] as const;

    themeKeys.forEach((key) => {
      const value = dto[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        themeInput[key] = value.trim();
      }
    });

    const appName = dto.appName?.trim();
    const logoUrl = dto.logoUrl?.trim();

    return {
      ...business,
      theme: normalizeThemeSettings(themeInput),
      branding: {
        ...business.branding,
        ...(appName ? { appName } : {}),
        ...(logoUrl ? { logoUrl } : {}),
      },
      logoKey: logoUrl ? null : business.logoKey,
    };
  }

  private buildEmailPreviewBookingPayload(): BookingNotificationPayload {
    const startAtUtc = new Date();
    startAtUtc.setUTCDate(startAtUtc.getUTCDate() + 1);
    startAtUtc.setUTCHours(15, 0, 0, 0);
    const endAtUtc = new Date(startAtUtc.getTime() + 60 * 60 * 1000);

    return {
      locationName: 'Sucursal principal',
      locationArrivalInstructions: 'El acceso vehicular está en la entrada lateral.',
      bookingId: 'vista-previa',
      updatedAt: new Date(),
      status: 'CONFIRMED',
      customerName: 'María González',
      customerEmail: 'cliente@ejemplo.com',
      customerPhone: '+58 412 123 4567',
      employeeName: 'Ana Pérez',
      employeeEmail: 'equipo@ejemplo.com',
      employeeTimezone: 'America/Caracas',
      startAtUtc,
      endAtUtc,
      durationMinutes: 60,
      totalPrice: '47.00',
      currency: 'USD',
      source: 'MANUAL',
      notes: 'Confirma por WhatsApp al llegar.',
      cancellationReason: null,
      services: [
        {
          name: 'Fade premium',
          durationMinutes: 45,
          price: '35.00',
          currency: 'USD',
          instructions: 'Trae el cabello limpio y húmedo.',
        },
        {
          name: 'Barba + perfilado',
          durationMinutes: 15,
          price: '12.00',
          currency: 'USD',
          instructions: null,
        },
      ],
    };
  }

  private resolvePreviewAppPublicUrl(): string {
    const appPublicUrl = this.configService.get<string>('APP_PUBLIC_URL')?.trim();
    return appPublicUrl || 'http://localhost:3000';
  }

  private buildPreviewUrl(appPublicUrl: string, path: string): string {
    const base = appPublicUrl.endsWith('/') ? appPublicUrl : `${appPublicUrl}/`;
    return new URL(path.replace(/^\/+/, ''), base).toString();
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
