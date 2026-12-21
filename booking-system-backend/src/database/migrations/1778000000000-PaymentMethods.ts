import { MigrationInterface, QueryRunner } from 'typeorm';
const PAYMENT_TEMPLATES = [
  {
    code: 'CASH',
    name: 'Efectivo',
    icon_name: 'Banknote',
    currencies: ['USD', 'VES'],
    labels: [],
    is_active: true,
  },
  {
    code: 'TRANSFER',
    name: 'Transferencia bancaria',
    icon_name: 'Landmark',
    currencies: ['USD', 'VES'],
    labels: ['Banco', 'Titular', 'Cuenta o IBAN', 'Identificación'],
    is_active: false,
  },
  {
    code: 'ZELLE',
    name: 'Zelle',
    icon_name: 'Wallet',
    currencies: ['USD'],
    labels: ['Correo o teléfono', 'Destinatario'],
    is_active: false,
  },
  {
    code: 'PAGO_MOVIL',
    name: 'Pago móvil',
    icon_name: 'Smartphone',
    currencies: ['VES'],
    labels: ['Banco', 'Teléfono', 'Cédula o RIF', 'Titular'],
    is_active: false,
  },
  {
    code: 'INSURANCE',
    name: 'Seguro médico',
    icon_name: 'ShieldCheck',
    currencies: ['USD', 'VES'],
    labels: [],
    is_active: false,
  },
];
export class PaymentMethods1778000000000 implements MigrationInterface {
  name = 'PaymentMethods1778000000000';
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE payment_methods (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, code varchar(64) NOT NULL, name varchar(120) NOT NULL,
      is_active boolean NOT NULL DEFAULT false, requires_confirmation boolean NOT NULL DEFAULT false, has_options boolean NOT NULL DEFAULT false,
      icon_name varchar(64) NOT NULL DEFAULT 'Wallet', image_url varchar(2048), instructions text NOT NULL DEFAULT '', conditions text NOT NULL DEFAULT '',
      fields jsonb NOT NULL DEFAULT '[]', options jsonb NOT NULL DEFAULT '[]', currencies jsonb NOT NULL DEFAULT '["USD"]', CONSTRAINT "UQ_payment_methods_tenant_code" UNIQUE(tenant_id,code));
      ALTER TABLE services ADD COLUMN payment_prices jsonb, ADD COLUMN payment_rates jsonb;
      ALTER TABLE bookings ADD COLUMN payment_snapshot jsonb;`);
    const data = PAYMENT_TEMPLATES.map((t) => ({
      ...t,
      fields: t.labels.map((label) => ({ label, value: '' })),
      requires_confirmation: t.code === 'INSURANCE',
      has_options: t.code === 'INSURANCE',
    }));
    const literal = JSON.stringify(data).replace(/'/g, "''");
    await q.query(`CREATE FUNCTION seed_tenant_payment_methods(target uuid) RETURNS void LANGUAGE sql AS $$
      INSERT INTO payment_methods(tenant_id,code,name,is_active,requires_confirmation,has_options,icon_name,currencies,fields)
      SELECT target,x->>'code',x->>'name',(x->>'is_active')::boolean,(x->>'requires_confirmation')::boolean,(x->>'has_options')::boolean,x->>'icon_name',x->'currencies',x->'fields'
      FROM jsonb_array_elements('${literal}'::jsonb) x ON CONFLICT(tenant_id,code) DO NOTHING;
      $$;
      SELECT seed_tenant_payment_methods(id) FROM tenants;
      CREATE FUNCTION tenant_payment_defaults() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM seed_tenant_payment_methods(NEW.id); RETURN NEW; END $$;
      CREATE TRIGGER tenant_payment_defaults AFTER INSERT ON tenants FOR EACH ROW EXECUTE FUNCTION tenant_payment_defaults();`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'DROP TRIGGER tenant_payment_defaults ON tenants; DROP FUNCTION tenant_payment_defaults(); DROP FUNCTION seed_tenant_payment_methods(uuid); ALTER TABLE bookings DROP COLUMN payment_snapshot; ALTER TABLE services DROP COLUMN payment_rates, DROP COLUMN payment_prices; DROP TABLE payment_methods;',
    );
  }
}
