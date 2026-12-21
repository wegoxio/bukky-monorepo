import { Controller, Get, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BillingPlanPrice } from '../billing/entities/plan-price.entity';
import { BillingPlan } from '../billing/entities/plan.entity';
import { CatalogApiKeyGuard } from './guards/api-key.guard';

@Controller('public/catalog')
@UseGuards(CatalogApiKeyGuard)
export class PublicCatalogController {
  constructor(
    @InjectRepository(BillingPlan) private readonly plans: Repository<BillingPlan>,
    @InjectRepository(BillingPlanPrice) private readonly prices: Repository<BillingPlanPrice>,
  ) {}

  @Get('plans')
  async listPlans() {
    const plans = await this.plans.find({
      where: { is_active: true, is_public: true },
      order: { sort_order: 'ASC', name: 'ASC' },
    });
    const prices = plans.length
      ? await this.prices
          .createQueryBuilder('price')
          .where('price.plan_id IN (:...ids)', { ids: plans.map((plan) => plan.id) })
          .andWhere('price.is_active = true')
          .orderBy('price.interval', 'ASC')
          .getMany()
      : [];

    return {
      version: 1,
      generated_at: new Date().toISOString(),
      plans: plans.map((plan) => ({
        code: plan.code,
        name: plan.name,
        description: plan.description,
        sort_order: plan.sort_order,
        limits: plan.limits,
        features: plan.features,
        prices: prices
          .filter((price) => price.plan_id === plan.id)
          .map(({ interval, currency, amount_minor }) => ({ interval, currency, amount_minor })),
      })),
    };
  }
}
