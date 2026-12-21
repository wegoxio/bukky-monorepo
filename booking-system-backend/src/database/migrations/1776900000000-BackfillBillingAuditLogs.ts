import { MigrationInterface, QueryRunner } from 'typeorm';

export class BackfillBillingAuditLogs1776900000000 implements MigrationInterface {
  name = 'BackfillBillingAuditLogs1776900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO audit_logs (
        actor_user_id, tenant_id, action, message, entity, entity_id,
        metadata, ip, user_agent, created_at
      )
      SELECT
        event.actor_user_id,
        event.tenant_id,
        event.type,
        left(event.message, 240),
        CASE
          WHEN event.invoice_id IS NOT NULL THEN 'billing_invoice'
          WHEN event.subscription_id IS NOT NULL THEN 'billing_subscription'
          ELSE 'billing_account'
        END,
        COALESCE(event.invoice_id::text, event.subscription_id::text, event.billing_account_id::text),
        COALESCE(event.metadata, '{}'::jsonb) || jsonb_build_object(
          'billing_account_id', event.billing_account_id,
          'subscription_id', event.subscription_id,
          'invoice_id', event.invoice_id,
          'billing_event_id', event.id
        ),
        NULL,
        NULL,
        event.created_at
      FROM billing_events event
      WHERE NOT EXISTS (
        SELECT 1
        FROM audit_logs audit
        WHERE audit.metadata ->> 'billing_event_id' = event.id::text
      )
    `);
    await queryRunner.query(`
      INSERT INTO audit_logs (
        actor_user_id, tenant_id, action, message, entity, entity_id,
        metadata, ip, user_agent, created_at
      )
      SELECT
        payment_event.actor_user_id,
        account.tenant_id,
        'PLAN_UPGRADED',
        left(
          'Plan actualizado de ' || COALESCE(previous_plan.name, 'Sin plan') ||
          ' a ' || current_plan.name || ' mediante pago manual.',
          240
        ),
        'billing_invoice',
        invoice.id::text,
        jsonb_build_object(
          'previous_plan_id', previous_plan.id,
          'previous_plan_name', previous_plan.name,
          'new_plan_id', current_plan.id,
          'new_plan_name', current_plan.name,
          'invoice_id', invoice.id,
          'subscription_id', current_subscription.id,
          'backfilled_upgrade_invoice_id', invoice.id
        ),
        NULL,
        NULL,
        COALESCE(invoice.paid_at, invoice.updated_at)
      FROM billing_invoices invoice
      JOIN billing_accounts account ON account.id = invoice.billing_account_id
      JOIN billing_subscriptions current_subscription ON current_subscription.id = invoice.subscription_id
      JOIN billing_plans current_plan ON current_plan.id = current_subscription.plan_id
      LEFT JOIN LATERAL (
        SELECT event.actor_user_id
        FROM billing_events event
        WHERE event.invoice_id = invoice.id
          AND event.type = 'MANUAL_PAYMENT_CONFIRMED'
        ORDER BY event.created_at DESC LIMIT 1
      ) payment_event ON true
      LEFT JOIN LATERAL (
        SELECT subscription.plan_id
        FROM billing_subscriptions subscription
        WHERE subscription.billing_account_id = invoice.billing_account_id
          AND subscription.id <> current_subscription.id
          AND subscription.created_at <= current_subscription.created_at
        ORDER BY subscription.created_at DESC LIMIT 1
      ) previous_subscription ON true
      LEFT JOIN billing_plans previous_plan ON previous_plan.id = previous_subscription.plan_id
      WHERE invoice.status = 'PAID'
        AND invoice.plan_price_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM audit_logs audit
          WHERE audit.action = 'PLAN_UPGRADED'
            AND audit.metadata ->> 'invoice_id' = invoice.id::text
        )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_logs
      WHERE metadata ? 'billing_event_id'
        AND metadata ->> 'billing_event_id' IN (SELECT id::text FROM billing_events)
         OR metadata ? 'backfilled_upgrade_invoice_id'
    `);
  }
}
