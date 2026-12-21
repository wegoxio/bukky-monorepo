import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

export type InvoiceStatus = 'OPEN' | 'PARTIALLY_PAID' | 'PAID' | 'VOID' | 'UNCOLLECTIBLE';

@Entity('billing_invoices')
@Index('UQ_billing_invoices_open_plan_request', ['billing_account_id', 'plan_price_id'], {
  unique: true,
  where: `"status" IN ('OPEN','PARTIALLY_PAID') AND "plan_price_id" IS NOT NULL`,
})
export class BillingInvoice extends BaseEntity {
  @Index('UQ_billing_invoices_number', { unique: true })
  @Column({ type: 'varchar', length: 40 })
  number: string;
  @Column({ type: 'uuid' }) billing_account_id: string;
  @Column({ type: 'uuid', nullable: true }) subscription_id: string | null;
  @Column({ type: 'uuid', nullable: true }) plan_price_id: string | null;
  @Column({ type: 'varchar', length: 20, default: 'OPEN' }) status: InvoiceStatus;
  @Column({ type: 'varchar', length: 3 }) currency: string;
  @Column({ type: 'integer' }) subtotal_minor: number;
  @Column({ type: 'integer', default: 0 }) tax_minor: number;
  @Column({ type: 'integer', default: 0 }) discount_minor: number;
  @Column({ type: 'integer' }) total_minor: number;
  @Column({ type: 'timestamptz' }) due_at: Date;
  @Column({ type: 'timestamptz', nullable: true }) paid_at: Date | null;
  @Column({ type: 'uuid', nullable: true }) coupon_id: string | null;
  @Column({ type: 'varchar', length: 40, nullable: true }) coupon_code: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) document_key: string | null;
  @Column({ type: 'varchar', length: 64, nullable: true }) document_sha256: string | null;
  @Column({ type: 'timestamptz', nullable: true }) document_generated_at: Date | null;
  @Column({ type: 'jsonb', default: {} }) metadata: Record<string, unknown>;
}
