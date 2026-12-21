import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBillingLifecycleAutomation1776800000000 implements MigrationInterface {
  name = 'AddBillingLifecycleAutomation1776800000000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE billing_subscriptions
        ADD COLUMN IF NOT EXISTS pending_plan_id uuid REFERENCES billing_plans(id),
        ADD COLUMN IF NOT EXISTS pending_plan_price_id uuid REFERENCES billing_plan_prices(id),
        ADD COLUMN IF NOT EXISTS pending_change_at timestamptz,
        ADD COLUMN IF NOT EXISTS pending_change_reason varchar(500),
        ADD COLUMN IF NOT EXISTS pending_change_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
      CREATE TABLE billing_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, billing_account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE,
        subscription_id uuid REFERENCES billing_subscriptions(id) ON DELETE SET NULL, invoice_id uuid REFERENCES billing_invoices(id) ON DELETE SET NULL,
        actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL, type varchar(60) NOT NULL, message varchar(500) NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'
      );
      CREATE INDEX "IDX_billing_events_tenant_created" ON billing_events(tenant_id, created_at DESC);
      CREATE INDEX "IDX_billing_events_type" ON billing_events(type);
      CREATE TABLE billing_notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        idempotency_key varchar(180) NOT NULL UNIQUE, tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        billing_account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE, type varchar(60) NOT NULL,
        recipient_email varchar(255) NOT NULL, recipient_name varchar(120), subject varchar(180) NOT NULL, html text NOT NULL, text text NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'PENDING', attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz, sent_at timestamptz, last_error text
      );
      CREATE INDEX "IDX_billing_notifications_due" ON billing_notifications(status, next_attempt_at, created_at);
    `);
  }
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS billing_notifications, billing_events CASCADE`);
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions DROP COLUMN IF EXISTS pending_change_by_user_id, DROP COLUMN IF EXISTS pending_change_reason, DROP COLUMN IF EXISTS pending_change_at, DROP COLUMN IF EXISTS pending_plan_price_id, DROP COLUMN IF EXISTS pending_plan_id`,
    );
  }
}
