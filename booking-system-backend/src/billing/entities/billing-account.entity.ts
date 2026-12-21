import { BaseEntity } from '../../common/entities/base.entity';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { Column, Entity, Index, JoinColumn, OneToOne } from 'typeorm';

export const BILLING_ACCOUNT_STATUSES = [
  'NOT_CONFIGURED',
  'TRIAL',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELLED',
] as const;

export type BillingAccountStatus = (typeof BILLING_ACCOUNT_STATUSES)[number];

@Entity('billing_accounts')
export class BillingAccount extends BaseEntity {
  @Index('UQ_billing_accounts_tenant_id', { unique: true })
  @Column({ type: 'uuid' })
  tenant_id: string;

  @OneToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;

  @Column({ type: 'varchar', length: 255, nullable: true })
  billing_email: string | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  legal_name: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  tax_id: string | null;

  @Column({ type: 'varchar', length: 2, default: 'VE' })
  country_code: string;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({ type: 'varchar', length: 64, default: 'America/Caracas' })
  timezone: string;

  @Index('IDX_billing_accounts_status')
  @Column({ type: 'varchar', length: 24, default: 'NOT_CONFIGURED' })
  status: BillingAccountStatus;
}
