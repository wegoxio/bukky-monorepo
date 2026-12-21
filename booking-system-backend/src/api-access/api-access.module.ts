import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillingPlanPrice } from '../billing/entities/plan-price.entity';
import { BillingPlan } from '../billing/entities/plan.entity';
import { ApiAccessController } from './api-access.controller';
import { ApiAccessService } from './api-access.service';
import { ApiKey } from './entities/api-key.entity';
import { CatalogApiKeyGuard } from './guards/api-key.guard';
import { PublicCatalogController } from './public-catalog.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TypeOrmModule.forFeature([ApiKey, BillingPlan, BillingPlanPrice]), AuditModule],
  controllers: [ApiAccessController, PublicCatalogController],
  providers: [ApiAccessService, CatalogApiKeyGuard],
})
export class ApiAccessModule {}
