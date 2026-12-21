import { BaseEntity } from '../../common/entities/base.entity';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
export type BusinessHours = Array<{
  day_of_week: number;
  is_open: boolean;
  intervals: Array<{ start: string; end: string }>;
}>;
@Entity('locations')
@Unique('UQ_locations_tenant_slug', ['tenant_id', 'slug'])
@Index('IDX_locations_tenant_active', ['tenant_id', 'is_active'])
export class Location extends BaseEntity {
  @Column('uuid') tenant_id: string;
  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;
  @Column({ length: 120 }) name: string;
  @Column({ length: 140 }) slug: string;
  @Column({ length: 32, default: 'ACTIVE' }) status: string;
  @Column({ default: false }) is_primary: boolean;
  @Column({ default: true }) is_active: boolean;
  @Column({ default: true }) is_public: boolean;
  @Column({ length: 255 }) address_line: string;
  @Column({ type: 'varchar', length: 120, nullable: true }) city: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) state: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) country: string | null;
  @Column({ type: 'varchar', length: 32, nullable: true }) postal_code: string | null;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) latitude: string;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) longitude: string;
  @Column({ length: 64, default: 'America/Caracas' }) timezone: string;
  @Column({ type: 'varchar', length: 40, nullable: true }) phone: string | null;
  @Column({ type: 'varchar', length: 40, nullable: true }) whatsapp: string | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) email: string | null;
  @Column({ type: 'text', nullable: true }) arrival_instructions: string | null;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) business_hours: BusinessHours;
}
