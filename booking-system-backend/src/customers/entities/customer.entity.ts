import { TenantBaseEntity } from '../../common/entities/tenant-base-entity';
import { Booking } from '../../bookings/entities/booking.entity';
import { Column, Entity, Index, OneToMany } from 'typeorm';

@Entity('customers')
@Index('IDX_customers_tenant_last_booking', ['tenant_id', 'last_booking_at'])
export class Customer extends TenantBaseEntity {
  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email_normalized: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true })
  phone_country_iso2: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone_national_number: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone_e164: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  first_booking_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  last_booking_at: Date | null;

  @Column({ type: 'int', default: 0 })
  total_bookings: number;

  @Column({ type: 'int', default: 0 })
  completed_bookings: number;

  @Column({ type: 'int', default: 0 })
  cancelled_bookings: number;

  @Column({ type: 'int', default: 0 })
  no_show_bookings: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: '0' })
  total_spent: string;

  @Column({ type: 'uuid', nullable: true })
  registered_user_id: string | null;

  @OneToMany(() => Booking, (booking) => booking.customer)
  bookings: Booking[];
}
