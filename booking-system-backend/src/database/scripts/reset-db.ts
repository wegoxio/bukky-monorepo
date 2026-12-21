/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
import * as dotenv from 'dotenv';
import { AppDataSource } from '../data-source';

dotenv.config();

type ResetOptions = {
  force: boolean;
  allowProduction: boolean;
  preserveSuperadmin: boolean;
};

function parseOptions(argv: string[]): ResetOptions {
  const args = new Set(argv);

  return {
    force: args.has('--force'),
    allowProduction: args.has('--allow-production'),
    preserveSuperadmin: args.has('--preserve-superadmin'),
  };
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

async function run(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));

  if (!options.force) {
    throw new Error('Missing --force flag. Example: pnpm run db:reset -- --force');
  }

  if (process.env.NODE_ENV === 'production' && !options.allowProduction) {
    throw new Error(
      'Refusing to reset database in production. Use --allow-production only if you are absolutely sure.',
    );
  }

  await AppDataSource.initialize();
  const queryRunner = AppDataSource.createQueryRunner();

  try {
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const preservedTables: string[] = [];
    if (options.preserveSuperadmin) {
      const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
      if (!email) throw new Error('SUPERADMIN_EMAIL is required to preserve the administrator.');
      await queryRunner.query(
        `CREATE TEMP TABLE reset_admin ON COMMIT DROP AS
         SELECT * FROM public.users WHERE lower(email) = $1 AND role = 'SUPER_ADMIN'
         AND tenant_id IS NULL AND is_active = true AND password_hash IS NOT NULL`,
        [email],
      );
      const saved = await queryRunner.query('SELECT count(*)::int AS count FROM reset_admin');
      if (saved[0]?.count !== 1) throw new Error('Expected exactly one active superadministrator.');
      for (const table of ['platform_settings', 'billing_plans', 'billing_plan_prices']) {
        const exists = await queryRunner.query('SELECT to_regclass($1) IS NOT NULL AS present', [
          `public.${table}`,
        ]);
        if (exists[0]?.present) {
          await queryRunner.query(
            `CREATE TEMP TABLE ${quoteIdentifier(`reset_${table}`)} ON COMMIT DROP AS SELECT * FROM public.${quoteIdentifier(table)}`,
          );
          preservedTables.push(table);
        }
      }
    }

    const rows = await queryRunner.query(
      `
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename NOT IN ('migrations', 'typeorm_metadata')
        ORDER BY tablename ASC
      `,
    );

    const tableNames: string[] = rows.map((row: { tablename: string }) => row.tablename);

    if (tableNames.length === 0) {
      console.log('No tables found to truncate.');
      await queryRunner.commitTransaction();
      return;
    }

    const qualifiedTables = tableNames.map(
      (tableName) => `${quoteIdentifier('public')}.${quoteIdentifier(tableName)}`,
    );

    const truncateSql = `TRUNCATE TABLE ${qualifiedTables.join(', ')} RESTART IDENTITY CASCADE`;
    await queryRunner.query(truncateSql);
    if (options.preserveSuperadmin) {
      await queryRunner.query('INSERT INTO public.users SELECT * FROM reset_admin');
      await queryRunner.query(`UPDATE public.users SET token_version = token_version + 1,
        failed_login_attempts = 0, last_failed_login_at = NULL, locked_until = NULL,
        mfa_pending_secret_encrypted = NULL, mfa_pending_expires_at = NULL`);
      for (const table of preservedTables) {
        await queryRunner.query(
          `INSERT INTO public.${quoteIdentifier(table)} SELECT * FROM ${quoteIdentifier(`reset_${table}`)}`,
        );
      }
    }

    await queryRunner.commitTransaction();
    console.log(`Database reset completed. Truncated ${tableNames.length} tables.`);
  } catch (error) {
    await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
    await AppDataSource.destroy();
  }
}

run().catch((error) => {
  console.error('Database reset failed:', error);
  process.exit(1);
});
