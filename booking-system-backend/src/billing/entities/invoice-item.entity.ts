import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity } from 'typeorm';

@Entity('billing_invoice_items')
export class BillingInvoiceItem extends BaseEntity {
  @Column({ type: 'uuid' }) invoice_id: string;
  @Column({ type: 'varchar', length: 255 }) description: string;
  @Column({ type: 'integer', default: 1 }) quantity: number;
  @Column({ type: 'integer' }) unit_amount_minor: number;
  @Column({ type: 'integer' }) amount_minor: number;
}
