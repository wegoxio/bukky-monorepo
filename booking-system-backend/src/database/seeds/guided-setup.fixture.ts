import { createHash } from 'crypto';
import { EntityManager } from 'typeorm';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { User } from '../../users/entities/user.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { UserAccessToken } from '../../auth/entities/user-access-token.entity';
import { BillingAccount } from '../../billing/entities/billing-account.entity';
import { BillingSubscription } from '../../billing/entities/subscription.entity';
import { BillingPlan } from '../../billing/entities/plan.entity';

export async function seedGuidedSetup(m: EntityManager, plan: BillingPlan) {
  if (process.env.E2E_DATABASE_CONFIRMATION !== 'bukky-e2e' || process.env.DB_NAME !== 'bukky_e2e')
    throw Error('Isolated E2E only');
  for (const mode of ['solo', 'team'])
    for (const device of ['desktop', 'mobile']) {
      const slug = `setup-${mode}-${device}`;
      const tenant = await m.getRepository(Tenant).save(
        m.create(Tenant, {
          name: `Setup ${mode} ${device}`,
          slug,
          operating_model: mode === 'solo' ? 'SOLO_PROVIDER' : 'TEAM',
          setup_required: true,
        }),
      );
      const user = await m.getRepository(User).save(
        m.create(User, {
          tenant_id: tenant.id,
          name: 'Persona de prueba',
          email: `${slug}@bukky.test`,
          role: 'TENANT_ADMIN',
          is_active: true,
          password_hash: null,
          invited_at: new Date(),
        }),
      );
      if (mode === 'solo') {
        await m.getRepository(Employee).save(
          m.create(Employee, {
            tenant_id: tenant.id,
            name: user.name,
            email: user.email,
            owner_user_id: user.id,
            is_active: true,
            schedule_timezone: 'UTC',
            slot_interval_minutes: 15,
          }),
        );
        tenant.primary_owner_user_id = user.id;
        await m.save(tenant);
      }
      const account = await m.getRepository(BillingAccount).save(
        m.create(BillingAccount, {
          tenant_id: tenant.id,
          legal_name: tenant.name,
          country_code: 'VE',
          currency: 'USD',
          timezone: 'UTC',
          status: 'TRIAL',
        }),
      );
      const end = new Date(Date.now() + 90 * 86400000);
      await m.getRepository(BillingSubscription).save(
        m.create(BillingSubscription, {
          billing_account_id: account.id,
          plan_id: plan.id,
          status: 'TRIALING',
          current_period_start: new Date(),
          current_period_end: end,
          trial_end_at: end,
          limits_snapshot: plan.limits,
          features_snapshot: plan.features,
          assignment_source: 'E2E_SEED',
        }),
      );
      const token = `bukky-e2e-guided-setup-${mode}-${device}-invitation-only`;
      await m.getRepository(UserAccessToken).save(
        m.create(UserAccessToken, {
          user_id: user.id,
          type: 'TENANT_ADMIN_INVITATION',
          token_hash: createHash('sha256').update(token).digest('hex'),
          email_snapshot: user.email,
          expires_at: new Date(Date.now() + 86400000),
        }),
      );
    }
}
