import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCustomersAndLinkBookings1776300000000 implements MigrationInterface {
  name = 'CreateCustomersAndLinkBookings1776300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "customers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "tenant_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "email" character varying(255),
        "email_normalized" character varying(255),
        "phone" character varying(30),
        "phone_country_iso2" character varying(2),
        "phone_national_number" character varying(20),
        "phone_e164" character varying(20),
        "first_booking_at" TIMESTAMP WITH TIME ZONE,
        "last_booking_at" TIMESTAMP WITH TIME ZONE,
        "total_bookings" integer NOT NULL DEFAULT 0,
        "completed_bookings" integer NOT NULL DEFAULT 0,
        "cancelled_bookings" integer NOT NULL DEFAULT 0,
        "no_show_bookings" integer NOT NULL DEFAULT 0,
        "total_spent" numeric(12,2) NOT NULL DEFAULT 0,
        "registered_user_id" uuid,
        CONSTRAINT "PK_customers" PRIMARY KEY ("id"),
        CONSTRAINT "FK_customers_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_customers_registered_user" FOREIGN KEY ("registered_user_id") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_customers_tenant_id" ON "customers" ("tenant_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_customers_tenant_last_booking" ON "customers" ("tenant_id", "last_booking_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_customers_tenant_email" ON "customers" ("tenant_id", "email_normalized") WHERE "email_normalized" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_customers_tenant_phone" ON "customers" ("tenant_id", "phone_e164") WHERE "email_normalized" IS NULL AND "phone_e164" IS NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "customer_id" uuid`);
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "FK_bookings_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_bookings_customer_id" ON "bookings" ("customer_id")`,
    );

    await queryRunner.query(`
      WITH booking_identity AS (
        SELECT b.*,
          CASE
            WHEN NULLIF(lower(trim(b.customer_email)), '') IS NOT NULL THEN 'email:' || lower(trim(b.customer_email))
            WHEN NULLIF(trim(b.customer_phone_e164), '') IS NOT NULL THEN 'phone:' || trim(b.customer_phone_e164)
            ELSE 'booking:' || b.id::text
          END AS identity_key
        FROM bookings b
      ), grouped AS (
        SELECT tenant_id, identity_key,
          (array_agg(customer_name ORDER BY start_at_utc DESC))[1] AS name,
          (array_agg(NULLIF(trim(customer_email), '') ORDER BY start_at_utc DESC) FILTER (WHERE NULLIF(trim(customer_email), '') IS NOT NULL))[1] AS email,
          (array_agg(NULLIF(trim(customer_phone), '') ORDER BY start_at_utc DESC) FILTER (WHERE NULLIF(trim(customer_phone), '') IS NOT NULL))[1] AS phone,
          (array_agg(customer_phone_country_iso2 ORDER BY start_at_utc DESC) FILTER (WHERE customer_phone_country_iso2 IS NOT NULL))[1] AS phone_country_iso2,
          (array_agg(customer_phone_national_number ORDER BY start_at_utc DESC) FILTER (WHERE customer_phone_national_number IS NOT NULL))[1] AS phone_national_number,
          (array_agg(customer_phone_e164 ORDER BY start_at_utc DESC) FILTER (WHERE customer_phone_e164 IS NOT NULL))[1] AS phone_e164,
          min(start_at_utc) AS first_booking_at,
          max(start_at_utc) AS last_booking_at,
          count(*)::int AS total_bookings,
          count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_bookings,
          count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_bookings,
          count(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_show_bookings,
          coalesce(sum(total_price::numeric) FILTER (WHERE status = 'COMPLETED'), 0) AS total_spent
        FROM booking_identity
        GROUP BY tenant_id, identity_key
      )
      INSERT INTO customers (
        id, tenant_id, name, email, email_normalized, phone, phone_country_iso2,
        phone_national_number, phone_e164, first_booking_at, last_booking_at,
        total_bookings, completed_bookings, cancelled_bookings, no_show_bookings, total_spent
      )
      SELECT md5(tenant_id::text || ':' || identity_key)::uuid, tenant_id, name, email,
        CASE WHEN identity_key LIKE 'email:%' THEN substring(identity_key from 7) ELSE NULL END,
        phone, phone_country_iso2, phone_national_number, phone_e164,
        first_booking_at, last_booking_at, total_bookings, completed_bookings,
        cancelled_bookings, no_show_bookings, total_spent
      FROM grouped
    `);

    await queryRunner.query(`
      UPDATE bookings b SET customer_id = md5(
        b.tenant_id::text || ':' || CASE
          WHEN NULLIF(lower(trim(b.customer_email)), '') IS NOT NULL THEN 'email:' || lower(trim(b.customer_email))
          WHEN NULLIF(trim(b.customer_phone_e164), '') IS NOT NULL THEN 'phone:' || trim(b.customer_phone_e164)
          ELSE 'booking:' || b.id::text
        END
      )::uuid
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP CONSTRAINT IF EXISTS "FK_bookings_customer"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_bookings_customer_id"`);
    await queryRunner.query(`ALTER TABLE "bookings" DROP COLUMN IF EXISTS "customer_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "customers"`);
  }
}
