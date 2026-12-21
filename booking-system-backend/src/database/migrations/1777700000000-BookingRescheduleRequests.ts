import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingRescheduleRequests1777700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE booking_reschedule_requests (
      booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      request_key varchar(128) NOT NULL,
      requested_start timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (booking_id,request_key)
    )`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE booking_reschedule_requests');
  }
}
