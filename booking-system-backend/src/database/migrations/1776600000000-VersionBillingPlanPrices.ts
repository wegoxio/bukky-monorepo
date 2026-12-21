import { MigrationInterface, QueryRunner } from 'typeorm';

export class VersionBillingPlanPrices1776600000000 implements MigrationInterface {
  name = 'VersionBillingPlanPrices1776600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE billing_plan_prices ADD COLUMN IF NOT EXISTS valid_from timestamptz NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_plan_prices ADD COLUMN IF NOT EXISTS archived_at timestamptz`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_plan_prices DROP CONSTRAINT IF EXISTS uq_billing_plan_prices`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_billing_plan_prices_plan_interval_currency"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_plan_prices_active" ON billing_plan_prices(plan_id, "interval", currency) WHERE is_active=true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_billing_plan_prices_active"`);
    await queryRunner.query(
      `ALTER TABLE billing_plan_prices ADD CONSTRAINT uq_billing_plan_prices UNIQUE(plan_id, "interval", currency)`,
    );
    await queryRunner.query(`ALTER TABLE billing_plan_prices DROP COLUMN IF EXISTS archived_at`);
    await queryRunner.query(`ALTER TABLE billing_plan_prices DROP COLUMN IF EXISTS valid_from`);
  }
}
