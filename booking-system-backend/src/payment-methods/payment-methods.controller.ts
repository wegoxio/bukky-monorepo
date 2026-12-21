import { FileInterceptor } from '@nestjs/platform-express';
import { UploadedFile, UseInterceptors } from '@nestjs/common';
import { S3StorageService } from '../tenant-settings/services/s3-storage.service';
import {
  BadRequestException,
  NotFoundException,
  ParseUUIDPipe,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { CurrentJwtUser } from '../auth/types';
import { lockTenantOperations } from '../common/operational-rules';
import { BillingService } from '../billing/billing.service';
import { AuditService } from '../audit/audit.service';
import { PaymentMethod } from './payment-method.entity';
import { normalizeMethod, PAYMENT_TEMPLATES, paymentChoices } from './payment-rules';
import { Service } from '../services/entity/service.entity';

@Controller('payment-methods')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('TENANT_ADMIN', 'SUPER_ADMIN')
export class PaymentMethodsController {
  constructor(
    private readonly db: DataSource,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
    private readonly storage: S3StorageService,
  ) {}
  private tenant(user: CurrentJwtUser, query?: string) {
    const id = user.role === 'SUPER_ADMIN' ? query : user.tenant_id;
    if (!id || !/^[-a-f0-9]{36}$/i.test(id))
      throw new BadRequestException('Selecciona el negocio para configurar sus métodos de pago.');
    return id;
  }
  @Get('templates') templates() {
    return PAYMENT_TEMPLATES;
  }
  @Get() list(@CurrentUser() user: CurrentJwtUser, @Query('tenant_id') query?: string) {
    return this.db.getRepository(PaymentMethod).find({
      where: { tenant_id: this.tenant(user, query) },
      order: { created_at: 'ASC', name: 'ASC' },
    });
  }
  @Get('overview') async overview(
    @CurrentUser() user: CurrentJwtUser,
    @Query('tenant_id') query?: string,
  ) {
    const tenant_id = this.tenant(user, query);
    const [methods, services, counts] = await Promise.all([
      this.list(user, query),
      this.db.getRepository(Service).find({
        where: { tenant_id },
        select: {
          id: true,
          name: true,
          is_active: true,
          payment_rates: true,
          payment_prices: true,
          currency: true,
          price: true,
        },
      }),
      this.db.query<Array<{ method_id: string; completed: string }>>(
        "SELECT payment_snapshot->>'method_id' AS method_id, COUNT(*)::text AS completed FROM bookings WHERE tenant_id=$1 AND status='COMPLETED' AND payment_snapshot IS NOT NULL GROUP BY payment_snapshot->>'method_id'",
        [tenant_id],
      ),
    ]);
    return methods.map((method) => ({
      ...method,
      completed_bookings: Number(counts.find((c) => c.method_id === method.id)?.completed ?? 0),
      services: services
        .filter((service) =>
          service.payment_rates?.length
            ? service.payment_rates.some((rate) => rate.method_id === method.id)
            : method.code === 'CASH',
        )
        .map((service) => ({
          id: service.id,
          name: service.name,
          is_active: service.is_active,
          available:
            service.is_active &&
            paymentChoices(service, methods).some((choice) => choice.method_id === method.id),
        })),
    }));
  }
  @Get('service/:id') async choices(
    @CurrentUser() user: CurrentJwtUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('tenant_id') query?: string,
  ) {
    const tenant_id = this.tenant(user, query);
    const service = await this.db.getRepository(Service).findOneBy({ id, tenant_id });
    if (!service) throw new NotFoundException('No se encontró el servicio.');
    return paymentChoices(service, await this.list(user, query));
  }
  @Post('image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 4 * 1024 * 1024, files: 1 },
      fileFilter: (_r, file, cb) =>
        cb(null, ['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)),
    }),
  )
  async image(
    @CurrentUser() user: CurrentJwtUser,
    @UploadedFile() file: { buffer: Buffer; mimetype: string },
    @Query('tenant_id') query?: string,
  ) {
    const tenant_id = this.tenant(user, query);
    if (!file?.buffer?.length)
      throw new BadRequestException('Selecciona una imagen PNG, JPG o WEBP de hasta 4 MB.');
    if (!(await this.billing.getAccessPolicy(tenant_id)).can_configure)
      throw new BadRequestException('Regulariza el plan para configurar imágenes.');
    const ext =
      file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const image_url = await this.storage.uploadObject({
      key: `tenants/${tenant_id}/payment-methods/${randomUUID()}.${ext}`,
      body: file.buffer,
      contentType: file.mimetype,
    });
    return { image_url };
  }
  @Post() create(
    @CurrentUser() user: CurrentJwtUser,
    @Body() dto: unknown,
    @Query('tenant_id') query?: string,
  ) {
    return this.save(user, dto, undefined, query);
  }
  @Put(':id') update(
    @CurrentUser() user: CurrentJwtUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: unknown,
    @Query('tenant_id') query?: string,
  ) {
    return this.save(user, dto, id, query);
  }
  private async save(user: CurrentJwtUser, dto: unknown, id?: string, query?: string) {
    const tenant_id = this.tenant(user, query);
    return this.db.transaction(async (m) => {
      await lockTenantOperations(m, tenant_id);
      if (!(await this.billing.getAccessPolicy(tenant_id)).can_configure)
        throw new BadRequestException('Regulariza el plan para configurar los métodos de pago.');
      const repo = m.getRepository(PaymentMethod);
      const previous = id ? ((await repo.findOneBy({ id, tenant_id })) ?? undefined) : undefined;
      if (id && !previous) throw new NotFoundException('No se encontró el método.');
      const normalized = normalizeMethod(dto, previous);
      const duplicate = await repo.findOneBy({ tenant_id, name: normalized.name });
      if (duplicate && duplicate.id !== id)
        throw new BadRequestException('Ya existe un método con ese nombre.');
      if (!previous && (await repo.countBy({ tenant_id })) >= 100)
        throw new BadRequestException('El negocio admite hasta 100 métodos.');
      const result = await repo.save(
        repo.create({
          ...previous,
          tenant_id,
          code: previous?.code ?? randomUUID(),
          ...normalized,
        }),
      );
      await this.audit.log(
        {
          tenant_id,
          actor_user_id: user.sub,
          action: id ? 'PAYMENT_METHOD_UPDATED' : 'PAYMENT_METHOD_CREATED',
          entity: 'payment_method',
          entity_id: result.id,
          metadata: { name: result.name },
        },
        m,
      );
      return result;
    });
  }
}
