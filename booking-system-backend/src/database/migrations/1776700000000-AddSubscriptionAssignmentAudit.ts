import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubscriptionAssignmentAudit1776700000000 implements MigrationInterface {
  name = 'AddSubscriptionAssignmentAudit1776700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions ADD COLUMN IF NOT EXISTS assignment_source varchar(30) NOT NULL DEFAULT 'SYSTEM'`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions ADD COLUMN IF NOT EXISTS assigned_by_user_id uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions ADD COLUMN IF NOT EXISTS assignment_reason varchar(500)`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions ADD CONSTRAINT "FK_billing_subscriptions_assigned_by" FOREIGN KEY (assigned_by_user_id) REFERENCES users(id) ON DELETE SET NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions DROP CONSTRAINT IF EXISTS "FK_billing_subscriptions_assigned_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions DROP COLUMN IF EXISTS assignment_reason`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions DROP COLUMN IF EXISTS assigned_by_user_id`,
    );
    await queryRunner.query(
      `ALTER TABLE billing_subscriptions DROP COLUMN IF EXISTS assignment_source`,
    );
  }
}
