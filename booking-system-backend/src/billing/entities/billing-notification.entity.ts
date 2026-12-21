import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

@Entity('billing_notifications')
export class BillingNotification extends BaseEntity {
  @Index('UQ_billing_notifications_key', { unique: true })
  @Column({ type: 'varchar', length: 180 })
  idempotency_key: string;
  @Column({ type: 'uuid' }) tenant_id: string;
  @Column({ type: 'uuid' }) billing_account_id: string;
  @Column({ type: 'varchar', length: 60 }) type: string;
  @Column({ type: 'varchar', length: 255 }) recipient_email: string;
  @Column({ type: 'varchar', length: 120, nullable: true }) recipient_name: string | null;
  @Column({ type: 'varchar', length: 180 }) subject: string;
  @Column({ type: 'text' }) html: string;
  @Column({ type: 'text' }) text: string;
  @Index() @Column({ type: 'varchar', length: 20, default: 'PENDING' }) status: string;
  @Column({ type: 'integer', default: 0 }) attempts: number;
  @Column({ type: 'timestamptz', nullable: true }) next_attempt_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) sent_at: Date | null;
  @Column({ type: 'text', nullable: true }) last_error: string | null;
}
