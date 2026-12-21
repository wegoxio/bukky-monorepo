import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

export type PlanLimits = {
  active_admins: number;
  active_employees: number;
  active_services: number;
  monthly_bookings: number;
  locations: number;
};

export type PlanFeatures = {
  excel_exports: boolean;
  advanced_reports: boolean;
  full_branding: boolean;
  audit_history_days: number;
  mfa: boolean;
};

@Entity('billing_plans')
export class BillingPlan extends BaseEntity {
  @Index('UQ_billing_plans_code', { unique: true })
  @Column({ type: 'varchar', length: 40 })
  code: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'boolean', default: true })
  is_public: boolean;

  @Column({ type: 'integer', default: 0 })
  trial_days: number;

  @Column({ type: 'integer', default: 0 })
  sort_order: number;

  @Column({ type: 'jsonb' })
  limits: PlanLimits;

  @Column({ type: 'jsonb' })
  features: PlanFeatures;
}
