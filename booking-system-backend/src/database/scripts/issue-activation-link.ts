/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call */
/**
 * Genera el enlace de activación de un administrador del negocio usando el
 * mismo servicio que usa el panel (reenviar invitación). Es la vía para
 * trabajar en local, donde MAIL_ENABLED=false impide que el correo salga.
 *
 *   pnpm run activation-link -- --email=usuario@correo.com
 */
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../../app.module';
import { AccountAccessService } from '../../auth/account-access.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { User } from '../../users/entities/user.entity';
import { Tenant } from '../../tenant/entities/tenant.entity';

type InvitationEmailInput = {
  email: string;
  name: string;
  tenantId: string;
  tenantName: string;
  setupUrl: string;
  expiresAt: Date;
  idempotencyKey: string;
};

function parseEmail(argv: string[]): string {
  const arg = argv.find((value) => value.startsWith('--email='));
  const raw = arg ? arg.slice('--email='.length) : (process.env.EMAIL ?? '');
  const email = raw.trim().toLowerCase();
  if (!email) throw new Error('Falta --email=usuario@correo.com');
  return email;
}

async function run(): Promise<void> {
  const email = parseEmail(process.argv.slice(2));
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['warn', 'error'],
  });
  try {
    const notifications = app.get(NotificationsService);
    const original = notifications.sendTenantAdminInvitationEmail.bind(notifications);
    notifications.sendTenantAdminInvitationEmail = async (
      input: InvitationEmailInput,
    ): Promise<void> => {
      console.log(`ACTIVATION_URL=${input.setupUrl}`);
      console.log(`EXPIRES_AT=${input.expiresAt.toISOString()}`);
      await original(input);
    };

    const dataSource = app.get(DataSource);
    const user = await dataSource.getRepository(User).findOneBy({ email });
    if (!user) throw new Error(`No existe un usuario con el correo ${email}`);
    const tenant = user.tenant_id
      ? await dataSource.getRepository(Tenant).findOneBy({ id: user.tenant_id })
      : null;

    const access = app.get(AccountAccessService);
    const result = await access.resendTenantAdminInvitation(user, {
      sub: user.id,
      id: user.id,
      name: user.name,
      email: user.email,
      role: 'SUPER_ADMIN',
      tenant_id: null,
      session_id: null,
      token_version: user.token_version,
      is_active: true,
      tenant: tenant
        ? { id: tenant.id, name: tenant.name, slug: tenant.slug, is_active: tenant.is_active }
        : null,
    });
    console.log(`EXPIRES_AT=${result.expires_at.toISOString()}`);
  } finally {
    await app.close();
  }
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
