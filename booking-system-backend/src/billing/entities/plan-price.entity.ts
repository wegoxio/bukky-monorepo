import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BillingPlan } from './plan.entity';

export type BillingInterval = 'MONTH' | 'YEAR';

@Entity('billing_plan_prices')
@Index('UQ_billing_plan_prices_active', ['plan_id', 'interval', 'currency'], {
  unique: true,
  where: `"is_active" = true`,
})
export class BillingPlanPrice extends BaseEntity {
  @Column({ type: 'uuid' })
  plan_id: string;

  @ManyToOne(() => BillingPlan, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plan_id' })
  plan: BillingPlan;

  @Column({ type: 'varchar', length: 10 })
  interval: BillingInterval;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({ type: 'integer' })
  amount_minor: number;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  valid_from: Date;

  @Column({ type: 'timestamptz', nullable: true })
  archived_at: Date | null;
}
