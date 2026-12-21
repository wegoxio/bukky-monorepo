import { MigrationInterface, QueryRunner } from 'typeorm';

export class PreserveBillingTerms1777600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE billing_subscriptions ADD COLUMN pending_terms jsonb`);
    await queryRunner.query(
      `UPDATE billing_subscriptions s SET pending_terms=jsonb_build_object('limits',p.limits,'features',p.features) FROM billing_plans p WHERE p.id=s.pending_plan_id`,
    );
    // Historical records have no original snapshot; preserve the data available at migration.
    await queryRunner.query(
      `UPDATE billing_invoices i SET metadata=metadata || jsonb_build_object('customer_snapshot',jsonb_build_object('legal_name',a.legal_name,'billing_email',a.billing_email,'tax_id',a.tax_id,'country_code',a.country_code,'tenant_name',t.name,'tenant_slug',t.slug,'address_line',t.address_line,'city',t.city,'state',t.state,'country',t.country,'postal_code',t.postal_code,'phone',t.phone,'public_email',t.public_email),'snapshot_backfilled',true) FROM billing_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE i.billing_account_id=a.id AND NOT (i.metadata ? 'customer_snapshot')`,
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE billing_subscriptions DROP COLUMN pending_terms`);
  }
}
