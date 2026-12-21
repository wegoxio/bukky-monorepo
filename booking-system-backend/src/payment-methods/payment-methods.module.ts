import { TenantSettingsModule } from '../tenant-settings/tenant-settings.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentMethod } from './payment-method.entity';
import { PaymentMethodsController } from './payment-methods.controller';
import { BillingModule } from '../billing/billing.module';
import { AuditModule } from '../audit/audit.module';
@Module({
  imports: [
    TypeOrmModule.forFeature([PaymentMethod]),
    BillingModule,
    AuditModule,
    TenantSettingsModule,
  ],
  controllers: [PaymentMethodsController],
})
export class PaymentMethodsModule {}
