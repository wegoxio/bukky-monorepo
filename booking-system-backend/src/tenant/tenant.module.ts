import { OperatingModelService } from './operating-model.service';
import { BusinessSetupService } from './business-setup.service';
import { BusinessSetupController } from './business-setup.controller';
import { BookingsModule } from '../bookings/bookings.module';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from './entities/tenant.entity';
import { AuditModule } from '../audit/audit.module';
import { TenantSetting } from '../tenant-settings/entities/tenant-setting.entity';
import { BillingAccount } from '../billing/entities/billing-account.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Tenant, TenantSetting, BillingAccount]),
    AuditModule,
    AuthModule,
    BillingModule,
    BookingsModule,
  ],
  controllers: [TenantController, BusinessSetupController],
  providers: [TenantService, OperatingModelService, BusinessSetupService],
})
export class TenantModule {}
