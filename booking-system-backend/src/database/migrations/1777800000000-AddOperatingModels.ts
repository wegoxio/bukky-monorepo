import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOperatingModels1777800000000 implements MigrationInterface {
  name = 'AddOperatingModels1777800000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE tenants ADD COLUMN operating_model varchar(24) NOT NULL DEFAULT 'TEAM',
      ADD COLUMN primary_owner_user_id uuid,
      ADD CONSTRAINT chk_tenant_operating_model CHECK (operating_model IN ('TEAM','SOLO_PROVIDER'));
      ALTER TABLE employees ADD COLUMN owner_user_id uuid;
      ALTER TABLE users ADD CONSTRAINT uq_users_tenant_identity UNIQUE (tenant_id,id);
      ALTER TABLE tenants ADD CONSTRAINT fk_tenant_primary_owner FOREIGN KEY (id,primary_owner_user_id)
        REFERENCES users(tenant_id,id) DEFERRABLE INITIALLY DEFERRED;
      ALTER TABLE employees ADD CONSTRAINT fk_employee_owner FOREIGN KEY (tenant_id,owner_user_id)
        REFERENCES users(tenant_id,id) DEFERRABLE INITIALLY DEFERRED;
      CREATE UNIQUE INDEX uq_employee_owner ON employees(tenant_id,owner_user_id) WHERE owner_user_id IS NOT NULL;`);
    await q.query(`CREATE FUNCTION validate_operating_model() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE tid uuid; model varchar; owner_id uuid;
      BEGIN
        IF TG_TABLE_NAME='tenants' THEN tid := COALESCE(NEW.id,OLD.id);
        ELSE tid := COALESCE(NEW.tenant_id,OLD.tenant_id); END IF;
        SELECT operating_model,primary_owner_user_id INTO model,owner_id FROM tenants WHERE id=tid;
        IF NOT FOUND THEN RETURN NULL; END IF;
        IF owner_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id=owner_id AND tenant_id=tid AND is_active AND role='TENANT_ADMIN') THEN
          RAISE EXCEPTION 'El propietario debe ser un administrador activo del negocio' USING ERRCODE='23514';
        END IF;
        IF model='SOLO_PROVIDER' AND (owner_id IS NULL
          OR (SELECT count(*) FROM employees WHERE tenant_id=tid AND is_active) <> 1
          OR NOT EXISTS (SELECT 1 FROM employees WHERE tenant_id=tid AND is_active AND owner_user_id=owner_id)) THEN
          RAISE EXCEPTION 'La modalidad individual requiere un único profesional activo vinculado al propietario' USING ERRCODE='23514';
        END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER tenant_operating_model AFTER INSERT OR UPDATE ON tenants DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_operating_model();
      CREATE CONSTRAINT TRIGGER employee_operating_model AFTER INSERT OR UPDATE OR DELETE ON employees DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_operating_model();
      CREATE CONSTRAINT TRIGGER user_operating_model AFTER UPDATE OR DELETE ON users DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_operating_model();`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM tenants WHERE operating_model='SOLO_PROVIDER' OR primary_owner_user_id IS NOT NULL)
      OR EXISTS (SELECT 1 FROM employees WHERE owner_user_id IS NOT NULL) THEN
      RAISE EXCEPTION 'No se puede retirar la modalidad mientras existan propietarios vinculados'; END IF; END $$;
      DROP TRIGGER user_operating_model ON users; DROP TRIGGER employee_operating_model ON employees;
      DROP TRIGGER tenant_operating_model ON tenants; DROP FUNCTION validate_operating_model();
      ALTER TABLE employees DROP CONSTRAINT fk_employee_owner; DROP INDEX uq_employee_owner;
      ALTER TABLE tenants DROP CONSTRAINT fk_tenant_primary_owner;
      ALTER TABLE users DROP CONSTRAINT uq_users_tenant_identity;
      ALTER TABLE employees DROP COLUMN owner_user_id;
      ALTER TABLE tenants DROP CONSTRAINT chk_tenant_operating_model, DROP COLUMN operating_model, DROP COLUMN primary_owner_user_id;`);
  }
}
