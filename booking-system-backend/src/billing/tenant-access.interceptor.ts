import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { BillingService } from './billing.service';
import { DataSource } from 'typeorm';
import { Tenant } from '../tenant/entities/tenant.entity';

/** Runs after route authentication guards. Reads, security and debt recovery remain available. */
@Injectable()
export class TenantAccessInterceptor implements NestInterceptor {
  constructor(
    private readonly billing: BillingService,
    private readonly db: DataSource,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<
      Request & {
        user?: { role: string; tenant_id: string | null };
      }
    >();
    if (
      request.user?.role !== 'TENANT_ADMIN' ||
      !request.user.tenant_id ||
      ['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    )
      return next.handle();
    const path = request.path.replace(/^\/api\//, '/');
    const recoveryAction = /^\/(auth|billing)(\/|$)/.test(path);
    if (
      !recoveryAction &&
      !path.startsWith('/business-setup') &&
      !/^\/payment-methods(\/|$)/.test(path)
    ) {
      const tenant = await this.db.getRepository(Tenant).findOneBy({ id: request.user.tenant_id });
      if (tenant?.setup_required && !tenant.setup_completed_at)
        throw new ForbiddenException({
          code: 'BUSINESS_SETUP_REQUIRED',
          message: 'Completa la configuración guiada antes de operar el negocio.',
        });
    }
    const existingBooking =
      request.method === 'PATCH' && /^\/bookings\/[\da-f-]+\/(status|reschedule)$/i.test(path);
    if (!recoveryAction && !existingBooking) {
      const access = await this.billing.getAccessPolicy(request.user.tenant_id);
      if (!access.can_configure)
        throw new ForbiddenException({
          code: 'SUBSCRIPTION_RESTRICTED',
          message:
            'El negocio está en modo limitado. Puedes consultar tus datos, gestionar citas existentes y regularizar el plan en Facturación.',
        });
    }
    return next.handle();
  }
}
