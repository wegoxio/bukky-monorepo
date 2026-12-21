import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../common/entities/base.entity';
import { Tenant } from '../tenant/entities/tenant.entity';
export type PaymentField = { label: string; value: string };
export type PaymentOption = {
  id: string;
  name: string;
  is_active: boolean;
  image_url: string | null;
  instructions: string;
  conditions: string;
  fields: PaymentField[];
};
export type PaymentPrice = { currency: string; price: string };
export type PaymentRate = {
  method_id: string;
  option_id: string | null;
  currency: string;
  price: string | null;
};
export type PaymentSnapshot = {
  method_id: string;
  option_id: string | null;
  method_name: string;
  option_name: string | null;
  icon_name: string;
  image_url: string | null;
  fields: PaymentField[];
  instructions: string;
  conditions: string;
  requires_confirmation: boolean;
  currency: string;
  unit_price: string;
};
@Entity('payment_methods')
@Index('UQ_payment_methods_tenant_code', ['tenant_id', 'code'], { unique: true })
export class PaymentMethod extends BaseEntity {
  @Column({ type: 'uuid' }) tenant_id: string;
  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;
  @Column({ type: 'varchar', length: 64 }) code: string;
  @Column({ type: 'varchar', length: 120 }) name: string;
  @Column({ default: false }) is_active: boolean;
  @Column({ default: false }) requires_confirmation: boolean;
  @Column({ default: false }) has_options: boolean;
  @Column({ type: 'varchar', length: 64, default: 'Wallet' }) icon_name: string;
  @Column({ type: 'varchar', length: 2048, nullable: true }) image_url: string | null;
  @Column({ type: 'text', default: '' }) instructions: string;
  @Column({ type: 'text', default: '' }) conditions: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) fields: PaymentField[];
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) options: PaymentOption[];
  @Column({ type: 'jsonb', default: () => '\'["USD"]\'::jsonb' }) currencies: string[];
}
