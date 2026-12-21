import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

export type CouponDiscountType = 'PERCENT' | 'FIXED';

@Entity('billing_coupons')
export class BillingCoupon extends BaseEntity {
  @Index('UQ_billing_coupons_code', { unique: true })
  @Column({ type: 'varchar', length: 40 })
  code: string;
  @Column({ type: 'varchar', length: 120 }) name: string;
  @Column({ type: 'varchar', length: 500, nullable: true }) description: string | null;
  @Column({ type: 'varchar', length: 20 }) discount_type: CouponDiscountType;
  @Column({ type: 'integer' }) discount_value: number;
  @Column({ type: 'varchar', length: 3, default: 'USD' }) currency: string;
  @Column({ type: 'boolean', default: true }) is_active: boolean;
  @Column({ type: 'timestamptz', nullable: true }) valid_from: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) valid_until: Date | null;
  @Column({ type: 'integer', nullable: true }) max_redemptions: number | null;
  @Column({ type: 'integer', default: 0 }) redemption_count: number;
  @Column({ type: 'jsonb', default: {} }) metadata: Record<string, unknown>;
}
