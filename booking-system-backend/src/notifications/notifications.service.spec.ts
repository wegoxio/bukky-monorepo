import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { NotificationsService } from './notifications.service';
import type { Location } from '../locations/entities/location.entity';
import type { Tenant } from '../tenant/entities/tenant.entity';
import type { S3StorageService } from '../tenant-settings/services/s3-storage.service';
import type { TenantSettingsService } from '../tenant-settings/tenant-settings.service';
import type { EmailProvider } from './providers/email-provider.interface';
import type { CurrentJwtUser } from '../auth/types';

const savedTheme = {
  primary: '#9759ef',
  secondary: '#e9e9ed',
  tertiary: '#1e1e1e',
  primaryHover: '#7f43d2',
  secondaryHover: '#f0f0f3',
  tertiaryHover: '#363636',
  textPrimary: '#2f3543',
  textSecondary: '#2d313b',
  textTertiary: '#5a5e68',
};

function createService(overrides: { tenant?: Partial<Tenant> | null } = {}) {
  const tenant = (
    overrides.tenant === undefined
      ? {
          id: 'tenant-1',
          name: 'Barberia Centro',
          slug: 'barberia-centro',
          public_email: 'contacto@barberia.test',
          phone: '+58 4121234567',
          address_line: 'Av. Principal, local 12',
          city: 'Caracas',
          state: 'Distrito Capital',
          country: 'Venezuela',
          postal_code: '1010',
        }
      : overrides.tenant
  ) as Tenant | null;

  const tenantsRepository = {
    findOne: jest.fn(() => Promise.resolve(tenant)),
  } as unknown as Repository<Tenant>;

  const locationsRepository = {
    findOneBy: jest.fn(() => Promise.resolve(null)),
  } as unknown as Repository<Location>;

  const tenantSettingsService = {
    findByTenantId: jest.fn(() =>
      Promise.resolve({
        id: 'settings-1',
        created_at: new Date('2026-03-18T10:00:00.000Z'),
        updated_at: new Date('2026-03-18T10:00:00.000Z'),
        tenant_id: 'tenant-1',
        scope: 'TENANT',
        theme: savedTheme,
        themeMode: 'AUTO',
        themeOverrides: {},
        branding: {
          appName: 'Barberia Centro',
          windowTitle: 'Barberia Centro | Panel',
          logoUrl: '/bukky-logo.svg',
          faviconUrl: '/favicon.ico',
        },
        logo_key: null,
        favicon_key: null,
      }),
    ),
  } as unknown as TenantSettingsService;

  const s3StorageService = {
    getPublicBaseUrl: jest.fn(() => 'https://assets.example.com'),
  } as unknown as S3StorageService;

  const configValues: Record<string, unknown> = {
    APP_PUBLIC_URL: 'https://app.example.com',
    MAIL_ENABLED: false,
  };

  const configService = {
    get: jest.fn((key: string) => configValues[key]),
  } as unknown as ConfigService;

  const emailProvider = {
    send: jest.fn(() => Promise.resolve(undefined)),
  } as unknown as EmailProvider;

  const service = new NotificationsService(
    tenantsRepository,
    locationsRepository,
    tenantSettingsService,
    s3StorageService,
    configService,
    emailProvider,
  );

  return { service };
}

const currentUser = {
  sub: 'user-1',
  id: 'user-1',
  name: 'Ana',
  email: 'ana@example.com',
  role: 'TENANT_ADMIN',
  tenant_id: 'tenant-1',
  session_id: null,
  token_version: 0,
  is_active: true,
} as unknown as CurrentJwtUser;

describe('NotificationsService.buildEmailPreview', () => {
  it('renders the customer booking email with the unsaved draft palette', async () => {
    const { service } = createService();

    const preview = await service.buildEmailPreview(
      {
        template: 'BOOKING',
        event: 'BOOKING_CONFIRMED',
        audience: 'CUSTOMER',
        primary: '#123456',
        secondary: '#f0f0f5',
        tertiary: '#202020',
        textPrimary: '#101010',
        textSecondary: '#303030',
        appName: 'Barberia Centro',
      },
      currentUser,
    );

    expect(preview.template).toBe('BOOKING');
    expect(preview.event).toBe('BOOKING_CONFIRMED');
    expect(preview.audience).toBe('CUSTOMER');
    expect(preview.subject).toContain('Barberia Centro');
    expect(preview.html).toContain('#123456');
    expect(preview.html).not.toContain('#9759ef');
    expect(preview.html).toContain('María González');
    expect(preview.text).toContain('María González');
  });

  it('keeps the saved palette when the preview has no theme overrides', async () => {
    const { service } = createService();

    const preview = await service.buildEmailPreview({ template: 'BOOKING' }, currentUser);

    expect(preview.html).toContain('#9759ef');
    expect(preview.event).toBe('BOOKING_CONFIRMED');
    expect(preview.audience).toBe('CUSTOMER');
  });

  it('renders the account access template when requested', async () => {
    const { service } = createService();

    const preview = await service.buildEmailPreview({ template: 'ACCOUNT_ACCESS' }, currentUser);

    expect(preview.template).toBe('ACCOUNT_ACCESS');
    expect(preview.event).toBeNull();
    expect(preview.audience).toBeNull();
    expect(preview.subject).toContain('Activación de acceso');
    expect(preview.html).toContain('#9759ef');
  });

  it('rejects preview requests without a business context', async () => {
    const { service } = createService();

    await expect(
      service.buildEmailPreview({ template: 'BOOKING' }, { ...currentUser, tenant_id: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
