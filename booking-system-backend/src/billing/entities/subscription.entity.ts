import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BillingAccount } from './billing-account.entity';
import { BillingPlan } from './plan.entity';
import type { PlanFeatures, PlanLimits } from './plan.entity';
import { BillingPlanPrice } from './plan-price.entity';

export type SubscriptionStatus =
  'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'GRACE' | 'CANCELED' | 'EXPIRED';

@Entity('billing_subscriptions')
@Index('UQ_billing_subscriptions_account_current', ['billing_account_id'], {
  unique: true,
  where: `"status" IN ('TRIALING','ACTIVE','PAST_DUE','GRACE')`,
})
export class BillingSubscription extends BaseEntity {
  @Column({ type: 'uuid' }) billing_account_id: string;
  @ManyToOne(() => BillingAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'billing_account_id' })
  billing_account: BillingAccount;

  @Column({ type: 'uuid' }) plan_id: string;
  @ManyToOne(() => BillingPlan) @JoinColumn({ name: 'plan_id' }) plan: BillingPlan;

  @Column({ type: 'uuid', nullable: true }) plan_price_id: string | null;
  @ManyToOne(() => BillingPlanPrice, { nullable: true })
  @JoinColumn({ name: 'plan_price_id' })
  plan_price: BillingPlanPrice | null;

  @Column({ type: 'varchar', length: 20 }) status: SubscriptionStatus;
  @Column({ type: 'timestamptz' }) current_period_start: Date;
  @Column({ type: 'timestamptz' }) current_period_end: Date;
  @Column({ type: 'timestamptz', nullable: true }) trial_end_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) grace_end_at: Date | null;
  @Column({ type: 'boolean', default: false }) cancel_at_period_end: boolean;
  @Column({ type: 'timestamptz', nullable: true }) canceled_at: Date | null;
  @Column({ type: 'jsonb' }) limits_snapshot: PlanLimits;
  @Column({ type: 'jsonb' }) features_snapshot: PlanFeatures;
  @Column({ type: 'varchar', length: 30, default: 'SYSTEM' }) assignment_source: string;
  @Column({ type: 'uuid', nullable: true }) assigned_by_user_id: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) assignment_reason: string | null;
  @Column({ type: 'uuid', nullable: true }) pending_plan_id: string | null;
  @Column({ type: 'jsonb', nullable: true }) pending_terms: {
    limits: PlanLimits;
    features: PlanFeatures;
  } | null;
  @Column({ type: 'uuid', nullable: true }) pending_plan_price_id: string | null;
  @Column({ type: 'timestamptz', nullable: true }) pending_change_at: Date | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) pending_change_reason: string | null;
  @Column({ type: 'uuid', nullable: true }) pending_change_by_user_id: string | null;
}
