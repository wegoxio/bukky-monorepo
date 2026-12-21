import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePlansSubscriptionsAndBillingLedger1776500000000 implements MigrationInterface {
  name = 'CreatePlansSubscriptionsAndBillingLedger1776500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE billing_plans (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        code varchar(40) NOT NULL UNIQUE, name varchar(100) NOT NULL, description varchar(255), is_active boolean NOT NULL DEFAULT true,
        is_public boolean NOT NULL DEFAULT true, trial_days integer NOT NULL DEFAULT 0, sort_order integer NOT NULL DEFAULT 0,
        limits jsonb NOT NULL, features jsonb NOT NULL
      );
      CREATE TABLE billing_plan_prices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        plan_id uuid NOT NULL REFERENCES billing_plans(id) ON DELETE CASCADE, "interval" varchar(10) NOT NULL,
        currency varchar(3) NOT NULL DEFAULT 'USD', amount_minor integer NOT NULL, is_active boolean NOT NULL DEFAULT true,
        CONSTRAINT chk_billing_price_interval CHECK ("interval" IN ('MONTH','YEAR')),
        CONSTRAINT chk_billing_price_amount CHECK (amount_minor >= 0),
        CONSTRAINT uq_billing_plan_prices UNIQUE(plan_id, "interval", currency)
      );
      CREATE TABLE billing_subscriptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        billing_account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE,
        plan_id uuid NOT NULL REFERENCES billing_plans(id), plan_price_id uuid REFERENCES billing_plan_prices(id),
        status varchar(20) NOT NULL, current_period_start timestamptz NOT NULL, current_period_end timestamptz NOT NULL,
        trial_end_at timestamptz, grace_end_at timestamptz, cancel_at_period_end boolean NOT NULL DEFAULT false, canceled_at timestamptz,
        limits_snapshot jsonb NOT NULL, features_snapshot jsonb NOT NULL,
        CONSTRAINT chk_billing_subscription_status CHECK (status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE','CANCELED','EXPIRED'))
      );
      CREATE UNIQUE INDEX "UQ_billing_subscriptions_account_current" ON billing_subscriptions(billing_account_id)
        WHERE status IN ('TRIALING','ACTIVE','PAST_DUE','GRACE');
      CREATE INDEX "IDX_billing_subscriptions_period_end" ON billing_subscriptions(status, current_period_end);
      CREATE TABLE billing_invoices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        number varchar(40) NOT NULL UNIQUE, billing_account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE,
        subscription_id uuid REFERENCES billing_subscriptions(id), plan_price_id uuid REFERENCES billing_plan_prices(id),
        status varchar(20) NOT NULL DEFAULT 'OPEN', currency varchar(3) NOT NULL, subtotal_minor integer NOT NULL,
        tax_minor integer NOT NULL DEFAULT 0, total_minor integer NOT NULL, due_at timestamptz NOT NULL, paid_at timestamptz, metadata jsonb NOT NULL DEFAULT '{}',
        CONSTRAINT chk_billing_invoice_status CHECK (status IN ('OPEN','PAID','VOID','UNCOLLECTIBLE'))
      );
      CREATE INDEX "IDX_billing_invoices_account_created" ON billing_invoices(billing_account_id, created_at DESC);
      CREATE UNIQUE INDEX "UQ_billing_invoices_open_plan_request" ON billing_invoices(billing_account_id, plan_price_id)
        WHERE status='OPEN' AND plan_price_id IS NOT NULL;
      CREATE TABLE billing_invoice_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        invoice_id uuid NOT NULL REFERENCES billing_invoices(id) ON DELETE CASCADE, description varchar(255) NOT NULL,
        quantity integer NOT NULL DEFAULT 1, unit_amount_minor integer NOT NULL, amount_minor integer NOT NULL
      );
      CREATE TABLE billing_payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        invoice_id uuid NOT NULL REFERENCES billing_invoices(id), billing_account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE,
        provider varchar(30) NOT NULL, provider_reference varchar(120) NOT NULL UNIQUE, status varchar(20) NOT NULL,
        currency varchar(3) NOT NULL, amount_minor integer NOT NULL, paid_at timestamptz, metadata jsonb NOT NULL DEFAULT '{}',
        CONSTRAINT chk_billing_payment_status CHECK (status IN ('SUCCEEDED','FAILED','REFUNDED'))
      );
    `);

    const limits = {
      trial: {
        active_admins: 3,
        active_employees: 5,
        active_services: 10,
        monthly_bookings: 500,
        locations: 1,
      },
      essential: {
        active_admins: 1,
        active_employees: 2,
        active_services: 10,
        monthly_bookings: 150,
        locations: 1,
      },
      growth: {
        active_admins: 3,
        active_employees: 8,
        active_services: 9999,
        monthly_bookings: 1000,
        locations: 1,
      },
      pro: {
        active_admins: 10,
        active_employees: 25,
        active_services: 9999,
        monthly_bookings: 5000,
        locations: 1,
      },
    };
    const features = {
      trial: {
        excel_exports: true,
        advanced_reports: true,
        full_branding: true,
        audit_history_days: 180,
        mfa: true,
      },
      essential: {
        excel_exports: false,
        advanced_reports: false,
        full_branding: false,
        audit_history_days: 30,
        mfa: false,
      },
      growth: {
        excel_exports: true,
        advanced_reports: true,
        full_branding: true,
        audit_history_days: 180,
        mfa: true,
      },
      pro: {
        excel_exports: true,
        advanced_reports: true,
        full_branding: true,
        audit_history_days: 3650,
        mfa: true,
      },
    };
    await queryRunner.query(
      `INSERT INTO billing_plans(code,name,description,is_public,trial_days,sort_order,limits,features) VALUES
       ('TRIAL_90','Trial 90 días','Prueba de lanzamiento con capacidades de Crecimiento',false,90,0,$1::jsonb,$2::jsonb),
       ('ESSENTIAL','Esencial','Para profesionales independientes y equipos pequeños',true,0,10,$3::jsonb,$4::jsonb),
       ('GROWTH','Crecimiento','Para negocios que están aumentando su operación',true,0,20,$5::jsonb,$6::jsonb),
       ('PRO','Profesional','Para operaciones consolidadas y equipos grandes',true,0,30,$7::jsonb,$8::jsonb)`,
      [
        JSON.stringify(limits.trial),
        JSON.stringify(features.trial),
        JSON.stringify(limits.essential),
        JSON.stringify(features.essential),
        JSON.stringify(limits.growth),
        JSON.stringify(features.growth),
        JSON.stringify(limits.pro),
        JSON.stringify(features.pro),
      ],
    );
    await queryRunner.query(`
      INSERT INTO billing_plan_prices(plan_id,"interval",currency,amount_minor)
      SELECT id, v.billing_interval, 'USD', v.amount FROM billing_plans p JOIN (VALUES
        ('ESSENTIAL','MONTH',900),('ESSENTIAL','YEAR',9000),('GROWTH','MONTH',1900),('GROWTH','YEAR',19000),('PRO','MONTH',3900),('PRO','YEAR',39000)
      ) v(code,billing_interval,amount) ON p.code=v.code
    `);
    await queryRunner.query(`
      INSERT INTO billing_subscriptions(billing_account_id,plan_id,status,current_period_start,current_period_end,trial_end_at,limits_snapshot,features_snapshot)
      SELECT ba.id,p.id,'TRIALING',now(),now()+interval '90 days',now()+interval '90 days',p.limits,p.features
      FROM billing_accounts ba CROSS JOIN billing_plans p WHERE p.code='TRIAL_90'
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(
      `UPDATE billing_accounts SET status='TRIAL' WHERE status='NOT_CONFIGURED'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS billing_payments, billing_invoice_items, billing_invoices, billing_subscriptions, billing_plan_prices, billing_plans CASCADE`,
    );
  }
}
