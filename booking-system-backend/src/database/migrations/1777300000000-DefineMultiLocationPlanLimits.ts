import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DefineMultiLocationPlanLimits1777300000000 implements MigrationInterface {
  name = 'DefineMultiLocationPlanLimits1777300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE billing_plans
      SET limits = jsonb_set(limits, '{locations}', '3'::jsonb, true),
          updated_at = now()
      WHERE code = 'GROWTH'
        AND COALESCE((limits->>'locations')::integer, 1) = 1
    `);
    await queryRunner.query(`
      UPDATE billing_plans
      SET limits = jsonb_set(limits, '{locations}', '10'::jsonb, true),
          updated_at = now()
      WHERE code = 'PRO'
        AND COALESCE((limits->>'locations')::integer, 1) = 1
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE billing_plans
      SET limits = jsonb_set(limits, '{locations}', '1'::jsonb, true),
          updated_at = now()
      WHERE (code = 'GROWTH' AND (limits->>'locations')::integer = 3)
         OR (code = 'PRO' AND (limits->>'locations')::integer = 10)
    `);
  }
}
