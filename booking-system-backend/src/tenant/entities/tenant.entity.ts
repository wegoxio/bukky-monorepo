import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

@Entity('tenants')
export class Tenant extends BaseEntity {
  @Column({ default: true }) setup_required?: boolean;
  @Column({ type: 'timestamptz', nullable: true }) setup_completed_at?: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) setup_data?: {
    location_id?: string;
    employee_id?: string;
    service_id?: string;
    schedule_saved?: boolean;
    payment_methods_saved?: boolean;
    pricing_saved?: boolean;
    revision?: number;
  };
  @Column({ type: 'varchar', length: 24, default: 'TEAM' }) operating_model:
    'SOLO_PROVIDER' | 'TEAM';
  @Column({ type: 'uuid', nullable: true }) primary_owner_user_id: string | null;
  invitation_status?: 'SENT' | 'FAILED';
  @Column()
  name: string;

  @Index({ unique: true })
  @Column()
  slug: string;

  @Column({
    type: 'boolean',
    default: true,
  })
  is_active: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  address_line: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  state: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  country: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  postal_code: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  public_email: string | null;
}
