import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

@Entity('billing_coupon_redemptions')
@Index('UQ_billing_coupon_redemptions_invoice', ['invoice_id'], { unique: true })
export class BillingCouponRedemption extends BaseEntity {
  @Column({ type: 'uuid' }) coupon_id: string;
  @Column({ type: 'uuid' }) invoice_id: string;
  @Column({ type: 'uuid' }) billing_account_id: string;
  @Column({ type: 'integer' }) discount_minor: number;
  @Column({ type: 'varchar', length: 40 }) code_snapshot: string;
  @Column({ type: 'jsonb', default: {} }) metadata: Record<string, unknown>;
}
