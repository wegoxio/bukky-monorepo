import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBillingAccounts1776400000000 implements MigrationInterface {
  name = 'CreateBillingAccounts1776400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "billing_accounts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "tenant_id" uuid NOT NULL,
        "billing_email" character varying(255),
        "legal_name" character varying(180),
        "tax_id" character varying(80),
        "country_code" character varying(2) NOT NULL DEFAULT 'VE',
        "currency" character varying(3) NOT NULL DEFAULT 'USD',
        "timezone" character varying(64) NOT NULL DEFAULT 'America/Caracas',
        "status" character varying(24) NOT NULL DEFAULT 'NOT_CONFIGURED',
        CONSTRAINT "PK_billing_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_billing_accounts_tenant_id" UNIQUE ("tenant_id"),
        CONSTRAINT "CHK_billing_accounts_status" CHECK ("status" IN ('NOT_CONFIGURED','TRIAL','ACTIVE','PAST_DUE','SUSPENDED','CANCELLED')),
        CONSTRAINT "FK_billing_accounts_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      INSERT INTO billing_accounts (tenant_id, billing_email, legal_name)
      SELECT id, public_email, name FROM tenants
      ON CONFLICT (tenant_id) DO NOTHING
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_billing_accounts_status" ON "billing_accounts" ("status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_accounts_status"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_accounts"`);
  }
}
