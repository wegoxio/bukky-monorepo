import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateApiKeys1777100000000 implements MigrationInterface {
  name = 'CreateApiKeys1777100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "api_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "name" varchar(100) NOT NULL,
        "note" varchar(500) NOT NULL,
        "prefix" varchar(32) NOT NULL,
        "key_hash" varchar(64) NOT NULL,
        "scopes" jsonb NOT NULL DEFAULT '["catalog:read"]'::jsonb,
        "allowed_origins" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "expires_at" TIMESTAMPTZ,
        "revoked_at" TIMESTAMPTZ,
        "last_used_at" TIMESTAMPTZ,
        "created_by_user_id" uuid,
        CONSTRAINT "PK_api_keys" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_api_keys_prefix" UNIQUE ("prefix")
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_api_keys_active" ON "api_keys" ("revoked_at", "expires_at")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "api_keys"');
  }
}
