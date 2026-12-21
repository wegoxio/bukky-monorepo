import { MigrationInterface, QueryRunner } from 'typeorm';
export class GuidedBusinessSetup1777900000000 implements MigrationInterface {
  name = 'GuidedBusinessSetup1777900000000';
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE tenants ADD COLUMN setup_required boolean NOT NULL DEFAULT false,
      ADD COLUMN setup_completed_at timestamptz, ADD COLUMN setup_data jsonb NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE tenants ALTER COLUMN setup_required SET DEFAULT true;`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'ALTER TABLE tenants DROP COLUMN setup_required, DROP COLUMN setup_completed_at, DROP COLUMN setup_data',
    );
  }
}
