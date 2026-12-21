import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExpandBillingPaymentsCouponsAndDocuments1777000000000 implements MigrationInterface {
  name = 'ExpandBillingPaymentsCouponsAndDocuments1777000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE billing_coupons (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        code varchar(40) NOT NULL, name varchar(120) NOT NULL, description varchar(500), discount_type varchar(20) NOT NULL,
        discount_value integer NOT NULL, currency varchar(3) NOT NULL DEFAULT 'USD', is_active boolean NOT NULL DEFAULT true,
        valid_from timestamptz, valid_until timestamptz, max_redemptions integer, redemption_count integer NOT NULL DEFAULT 0,
        metadata jsonb NOT NULL DEFAULT '{}',
        CONSTRAINT "UQ_billing_coupons_code" UNIQUE(code),
        CONSTRAINT chk_billing_coupon_type CHECK (discount_type IN ('PERCENT','FIXED')),
        CONSTRAINT chk_billing_coupon_value CHECK (discount_value > 0),
        CONSTRAINT chk_billing_coupon_redemptions CHECK (max_redemptions IS NULL OR max_redemptions > 0)
      );
      ALTER TABLE billing_invoices ADD COLUMN discount_minor integer NOT NULL DEFAULT 0;
      ALTER TABLE billing_invoices ADD COLUMN coupon_id uuid REFERENCES billing_coupons(id);
      ALTER TABLE billing_invoices ADD COLUMN coupon_code varchar(40);
      ALTER TABLE billing_invoices ADD COLUMN document_key varchar(500);
      ALTER TABLE billing_invoices ADD COLUMN document_sha256 varchar(64);
      ALTER TABLE billing_invoices ADD COLUMN document_generated_at timestamptz;
      ALTER TABLE billing_invoices DROP CONSTRAINT IF EXISTS chk_billing_invoice_status;
      ALTER TABLE billing_invoices ADD CONSTRAINT chk_billing_invoice_status CHECK (status IN ('OPEN','PARTIALLY_PAID','PAID','VOID','UNCOLLECTIBLE'));
      DROP INDEX IF EXISTS "UQ_billing_invoices_open_plan_request";
      CREATE UNIQUE INDEX "UQ_billing_invoices_open_plan_request" ON billing_invoices(billing_account_id, plan_price_id)
        WHERE status IN ('OPEN','PARTIALLY_PAID') AND plan_price_id IS NOT NULL;
      ALTER TABLE billing_payments ADD COLUMN method varchar(30) NOT NULL DEFAULT 'BANK_TRANSFER';
      ALTER TABLE billing_payments ADD CONSTRAINT chk_billing_payment_method CHECK (method IN ('BANK_TRANSFER','CASH','CARD_EXTERNAL','ZELLE','MOBILE_PAYMENT','OTHER'));
      CREATE TABLE billing_coupon_redemptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        coupon_id uuid NOT NULL REFERENCES billing_coupons(id), invoice_id uuid NOT NULL REFERENCES billing_invoices(id) ON DELETE CASCADE,
        billing_account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE, discount_minor integer NOT NULL,
        code_snapshot varchar(40) NOT NULL, metadata jsonb NOT NULL DEFAULT '{}',
        CONSTRAINT "UQ_billing_coupon_redemptions_invoice" UNIQUE(invoice_id)
      );
      CREATE INDEX "IDX_billing_coupon_redemptions_coupon" ON billing_coupon_redemptions(coupon_id, created_at DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS billing_coupon_redemptions;
      ALTER TABLE billing_payments DROP CONSTRAINT IF EXISTS chk_billing_payment_method;
      ALTER TABLE billing_payments DROP COLUMN IF EXISTS method;
      DROP INDEX IF EXISTS "UQ_billing_invoices_open_plan_request";
      CREATE UNIQUE INDEX "UQ_billing_invoices_open_plan_request" ON billing_invoices(billing_account_id, plan_price_id)
        WHERE status='OPEN' AND plan_price_id IS NOT NULL;
      ALTER TABLE billing_invoices DROP CONSTRAINT IF EXISTS chk_billing_invoice_status;
      ALTER TABLE billing_invoices ADD CONSTRAINT chk_billing_invoice_status CHECK (status IN ('OPEN','PAID','VOID','UNCOLLECTIBLE'));
      ALTER TABLE billing_invoices DROP COLUMN IF EXISTS document_generated_at, DROP COLUMN IF EXISTS document_sha256,
        DROP COLUMN IF EXISTS document_key, DROP COLUMN IF EXISTS coupon_code, DROP COLUMN IF EXISTS coupon_id, DROP COLUMN IF EXISTS discount_minor;
      DROP TABLE IF EXISTS billing_coupons;
    `);
  }
}
