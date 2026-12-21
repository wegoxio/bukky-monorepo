import { MigrationInterface, QueryRunner } from 'typeorm';

export class VersionBookingReminders1777500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE booking_reminders ADD COLUMN booking_start_at_utc timestamptz`,
    );
    await queryRunner.query(
      `UPDATE booking_reminders r SET booking_start_at_utc=b.start_at_utc FROM bookings b WHERE b.id=r.booking_id`,
    );
    await queryRunner.query(
      `ALTER TABLE booking_reminders ALTER COLUMN booking_start_at_utc SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE booking_reminders DROP CONSTRAINT "UQ_booking_reminders_delivery"`,
    );
    await queryRunner.query(
      `ALTER TABLE booking_reminders ADD CONSTRAINT "UQ_booking_reminders_delivery" UNIQUE (booking_id,audience,type,channel,booking_start_at_utc)`,
    );
  }
  down(): Promise<void> {
    throw new Error(
      'Esta migración conserva historial de entregas; revertir requiere reconciliar versiones previamente.',
    );
  }
}
