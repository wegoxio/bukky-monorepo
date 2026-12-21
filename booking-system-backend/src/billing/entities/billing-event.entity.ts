import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

@Entity('billing_events')
export class BillingEvent extends BaseEntity {
  @Index() @Column({ type: 'uuid' }) tenant_id: string;
  @Column({ type: 'uuid' }) billing_account_id: string;
  @Column({ type: 'uuid', nullable: true }) subscription_id: string | null;
  @Column({ type: 'uuid', nullable: true }) invoice_id: string | null;
  @Column({ type: 'uuid', nullable: true }) actor_user_id: string | null;
  @Index() @Column({ type: 'varchar', length: 60 }) type: string;
  @Column({ type: 'varchar', length: 500 }) message: string;
  @Column({ type: 'jsonb', default: {} }) metadata: Record<string, unknown>;
}
