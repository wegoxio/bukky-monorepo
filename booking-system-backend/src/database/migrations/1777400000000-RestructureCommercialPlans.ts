import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RestructureCommercialPlans1777400000000 implements MigrationInterface {
  name = 'RestructureCommercialPlans1777400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE billing_plans
      SET name = CASE code
            WHEN 'TRIAL_90' THEN 'Trial Bukky Base'
            WHEN 'ESSENTIAL' THEN 'Bukky Base'
            WHEN 'GROWTH' THEN 'Bukky Plus'
            WHEN 'PRO' THEN 'Bukky Pro'
          END,
          description = CASE code
            WHEN 'TRIAL_90' THEN 'Prueba Bukky Base durante 90 días antes de contratar.'
            WHEN 'ESSENTIAL' THEN 'Todo lo necesario para organizar citas, equipo y clientes desde una sucursal.'
            WHEN 'GROWTH' THEN 'Más capacidad, reportes avanzados y gestión de hasta 3 sucursales.'
            WHEN 'PRO' THEN 'Control integral para operaciones consolidadas de hasta 10 sucursales.'
          END,
          sort_order = CASE code
            WHEN 'TRIAL_90' THEN 0
            WHEN 'ESSENTIAL' THEN 10
            WHEN 'GROWTH' THEN 20
            WHEN 'PRO' THEN 30
          END,
          limits = CASE code
            WHEN 'TRIAL_90' THEN '{"active_admins":1,"active_employees":3,"active_services":20,"monthly_bookings":300,"locations":1}'::jsonb
            WHEN 'ESSENTIAL' THEN '{"active_admins":1,"active_employees":3,"active_services":20,"monthly_bookings":300,"locations":1}'::jsonb
            WHEN 'GROWTH' THEN '{"active_admins":3,"active_employees":10,"active_services":9999,"monthly_bookings":1500,"locations":3}'::jsonb
            WHEN 'PRO' THEN '{"active_admins":10,"active_employees":30,"active_services":9999,"monthly_bookings":5000,"locations":10}'::jsonb
          END,
          features = CASE code
            WHEN 'TRIAL_90' THEN '{"excel_exports":false,"advanced_reports":false,"full_branding":true,"audit_history_days":90,"mfa":true}'::jsonb
            WHEN 'ESSENTIAL' THEN '{"excel_exports":false,"advanced_reports":false,"full_branding":true,"audit_history_days":90,"mfa":true}'::jsonb
            WHEN 'GROWTH' THEN '{"excel_exports":true,"advanced_reports":true,"full_branding":true,"audit_history_days":365,"mfa":true}'::jsonb
            WHEN 'PRO' THEN '{"excel_exports":true,"advanced_reports":true,"full_branding":true,"audit_history_days":730,"mfa":true}'::jsonb
          END,
          updated_at = now()
      WHERE code IN ('TRIAL_90', 'ESSENTIAL', 'GROWTH', 'PRO')
    `);

    await queryRunner.query(`
      UPDATE billing_plan_prices price
      SET is_active = false, archived_at = now(), updated_at = now()
      FROM billing_plans plan
      WHERE price.plan_id = plan.id
        AND price.is_active = true
        AND plan.code IN ('ESSENTIAL', 'GROWTH', 'PRO')
    `);

    await queryRunner.query(`
      INSERT INTO billing_plan_prices
        (plan_id, "interval", currency, amount_minor, is_active, valid_from, archived_at)
      SELECT plan.id, value.interval, 'USD', value.amount_minor, true, now(), null
      FROM billing_plans plan
      CROSS JOIN LATERAL (
        VALUES
          ('MONTH'::varchar, CASE plan.code
            WHEN 'ESSENTIAL' THEN 3000
            WHEN 'GROWTH' THEN 4500
            WHEN 'PRO' THEN 6000
          END),
          ('YEAR'::varchar, CASE plan.code
            WHEN 'ESSENTIAL' THEN 30000
            WHEN 'GROWTH' THEN 45000
            WHEN 'PRO' THEN 60000
          END)
      ) AS value(interval, amount_minor)
      WHERE plan.code IN ('ESSENTIAL', 'GROWTH', 'PRO')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE billing_plan_prices price
      SET is_active = false, archived_at = now(), updated_at = now()
      FROM billing_plans plan
      WHERE price.plan_id = plan.id
        AND price.is_active = true
        AND plan.code IN ('ESSENTIAL', 'GROWTH', 'PRO')
    `);
    await queryRunner.query(`
      INSERT INTO billing_plan_prices
        (plan_id, "interval", currency, amount_minor, is_active, valid_from, archived_at)
      SELECT plan.id, value.interval, 'USD', value.amount_minor, true, now(), null
      FROM billing_plans plan
      CROSS JOIN LATERAL (
        VALUES
          ('MONTH'::varchar, CASE plan.code WHEN 'ESSENTIAL' THEN 900 WHEN 'GROWTH' THEN 1900 WHEN 'PRO' THEN 3900 END),
          ('YEAR'::varchar, CASE plan.code WHEN 'ESSENTIAL' THEN 9000 WHEN 'GROWTH' THEN 19000 WHEN 'PRO' THEN 39000 END)
      ) AS value(interval, amount_minor)
      WHERE plan.code IN ('ESSENTIAL', 'GROWTH', 'PRO')
    `);
    await queryRunner.query(`
      UPDATE billing_plans
      SET name = CASE code WHEN 'TRIAL_90' THEN 'Trial 90 días' WHEN 'ESSENTIAL' THEN 'Esencial' WHEN 'GROWTH' THEN 'Crecimiento' WHEN 'PRO' THEN 'Profesional' END,
          description = CASE code
            WHEN 'TRIAL_90' THEN 'Prueba de lanzamiento con capacidades de Crecimiento'
            WHEN 'ESSENTIAL' THEN 'Para profesionales independientes y equipos pequeños'
            WHEN 'GROWTH' THEN 'Para negocios que están aumentando su operación'
            WHEN 'PRO' THEN 'Para operaciones consolidadas y equipos grandes'
          END,
          limits = CASE code
            WHEN 'TRIAL_90' THEN '{"active_admins":3,"active_employees":5,"active_services":10,"monthly_bookings":500,"locations":1}'::jsonb
            WHEN 'ESSENTIAL' THEN '{"active_admins":1,"active_employees":2,"active_services":10,"monthly_bookings":150,"locations":1}'::jsonb
            WHEN 'GROWTH' THEN '{"active_admins":3,"active_employees":8,"active_services":9999,"monthly_bookings":1000,"locations":3}'::jsonb
            WHEN 'PRO' THEN '{"active_admins":10,"active_employees":25,"active_services":9999,"monthly_bookings":5000,"locations":10}'::jsonb
          END,
          updated_at = now()
      WHERE code IN ('TRIAL_90', 'ESSENTIAL', 'GROWTH', 'PRO')
    `);
  }
}
