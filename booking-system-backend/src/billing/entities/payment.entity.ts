import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

export type PaymentStatus = 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
export type PaymentMethod =
  'BANK_TRANSFER' | 'CASH' | 'CARD_EXTERNAL' | 'ZELLE' | 'MOBILE_PAYMENT' | 'OTHER';

@Entity('billing_payments')
export class BillingPayment extends BaseEntity {
  @Column({ type: 'uuid' }) invoice_id: string;
  @Column({ type: 'uuid' }) billing_account_id: string;
  @Column({ type: 'varchar', length: 30 }) provider: string;
  @Column({ type: 'varchar', length: 30, default: 'BANK_TRANSFER' }) method: PaymentMethod;
  @Index('UQ_billing_payments_provider_reference', { unique: true })
  @Column({ type: 'varchar', length: 120 })
  provider_reference: string;
  @Column({ type: 'varchar', length: 20 }) status: PaymentStatus;
  @Column({ type: 'varchar', length: 3 }) currency: string;
  @Column({ type: 'integer' }) amount_minor: number;
  @Column({ type: 'timestamptz', nullable: true }) paid_at: Date | null;
  @Column({ type: 'jsonb', default: {} }) metadata: Record<string, unknown>;
}
