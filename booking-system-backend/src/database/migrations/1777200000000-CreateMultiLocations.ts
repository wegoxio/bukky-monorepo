import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateMultiLocations1777200000000 implements MigrationInterface {
  name = 'CreateMultiLocations1777200000000';
  async up(q: QueryRunner) {
    await q.query(
      `CREATE TABLE "locations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(),"created_at" timestamptz NOT NULL DEFAULT now(),"updated_at" timestamptz NOT NULL DEFAULT now(),"tenant_id" uuid NOT NULL,"name" varchar(120) NOT NULL,"slug" varchar(140) NOT NULL,"status" varchar(32) NOT NULL DEFAULT 'ACTIVE',"is_primary" boolean NOT NULL DEFAULT false,"is_active" boolean NOT NULL DEFAULT true,"is_public" boolean NOT NULL DEFAULT true,"address_line" varchar(255) NOT NULL,"city" varchar(120),"state" varchar(120),"country" varchar(120),"postal_code" varchar(32),"latitude" decimal(10,7) NOT NULL,"longitude" decimal(10,7) NOT NULL,"timezone" varchar(64) NOT NULL DEFAULT 'America/Caracas',"phone" varchar(40),"whatsapp" varchar(40),"email" varchar(255),"arrival_instructions" text,"business_hours" jsonb NOT NULL DEFAULT '[]'::jsonb,CONSTRAINT "PK_locations" PRIMARY KEY("id"),CONSTRAINT "UQ_locations_tenant_slug" UNIQUE("tenant_id","slug"),CONSTRAINT "FK_locations_tenant" FOREIGN KEY("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE)`,
    );
    await q.query(
      `CREATE INDEX "IDX_locations_tenant_active" ON "locations"("tenant_id","is_active")`,
    );
    await q.query(
      `CREATE UNIQUE INDEX "UQ_locations_primary_per_tenant" ON "locations"("tenant_id") WHERE "is_primary" = true`,
    );
    await q.query(
      `INSERT INTO "locations"("tenant_id","name","slug","is_primary","address_line","city","state","country","postal_code","latitude","longitude","phone","email","business_hours") SELECT t.id, t.name || ' - Principal','principal',true,COALESCE(NULLIF(t.address_line,''),'Dirección pendiente de configurar'),t.city,t.state,t.country,t.postal_code,0,0,t.phone,t.public_email,'[]'::jsonb FROM tenants t`,
    );
    await q.query(
      `CREATE TABLE "service_locations"("service_id" uuid NOT NULL,"location_id" uuid NOT NULL,"is_active" boolean NOT NULL DEFAULT true,"price" decimal(10,2),"duration_minutes" integer,"created_at" timestamptz NOT NULL DEFAULT now(),CONSTRAINT "PK_service_locations" PRIMARY KEY("service_id","location_id"),CONSTRAINT "FK_service_locations_service" FOREIGN KEY("service_id") REFERENCES "services"("id") ON DELETE CASCADE,CONSTRAINT "FK_service_locations_location" FOREIGN KEY("location_id") REFERENCES "locations"("id") ON DELETE CASCADE)`,
    );
    await q.query(
      `CREATE INDEX "IDX_service_locations_location_active" ON "service_locations"("location_id","is_active")`,
    );
    await q.query(
      `INSERT INTO "service_locations"("service_id","location_id") SELECT s.id,l.id FROM services s JOIN locations l ON l.tenant_id=s.tenant_id AND l.is_primary=true`,
    );
    await q.query(
      `CREATE TABLE "employee_locations"("employee_id" uuid NOT NULL,"location_id" uuid NOT NULL,"is_primary" boolean NOT NULL DEFAULT false,"is_active" boolean NOT NULL DEFAULT true,"created_at" timestamptz NOT NULL DEFAULT now(),CONSTRAINT "PK_employee_locations" PRIMARY KEY("employee_id","location_id"),CONSTRAINT "FK_employee_locations_employee" FOREIGN KEY("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE,CONSTRAINT "FK_employee_locations_location" FOREIGN KEY("location_id") REFERENCES "locations"("id") ON DELETE CASCADE)`,
    );
    await q.query(
      `CREATE INDEX "IDX_employee_locations_location_active" ON "employee_locations"("location_id","is_active")`,
    );
    await q.query(
      `INSERT INTO "employee_locations"("employee_id","location_id","is_primary") SELECT e.id,l.id,true FROM employees e JOIN locations l ON l.tenant_id=e.tenant_id AND l.is_primary=true`,
    );
    await q.query(
      `ALTER TABLE "bookings" ADD COLUMN "location_id" uuid; ALTER TABLE "employee_schedule_rules" ADD COLUMN "location_id" uuid; ALTER TABLE "employee_schedule_breaks" ADD COLUMN "location_id" uuid; ALTER TABLE "audit_logs" ADD COLUMN "location_id" uuid; ALTER TABLE "services" ADD COLUMN "image_url" varchar(2048); ALTER TABLE "services" ADD COLUMN "image_key" varchar(512); ALTER TABLE "services" ADD COLUMN "icon_name" varchar(64);`,
    );
    await q.query(
      `UPDATE bookings b SET location_id=l.id FROM locations l WHERE l.tenant_id=b.tenant_id AND l.is_primary=true; UPDATE employee_schedule_rules r SET location_id=l.id FROM locations l WHERE l.tenant_id=r.tenant_id AND l.is_primary=true; UPDATE employee_schedule_breaks r SET location_id=l.id FROM locations l WHERE l.tenant_id=r.tenant_id AND l.is_primary=true; UPDATE audit_logs a SET location_id=l.id FROM locations l WHERE l.tenant_id=a.tenant_id AND l.is_primary=true;`,
    );
    await q.query(
      `ALTER TABLE bookings ALTER COLUMN location_id SET NOT NULL; ALTER TABLE employee_schedule_rules ALTER COLUMN location_id SET NOT NULL; ALTER TABLE employee_schedule_breaks ALTER COLUMN location_id SET NOT NULL; ALTER TABLE bookings ADD CONSTRAINT "FK_bookings_location" FOREIGN KEY(location_id) REFERENCES locations(id) ON DELETE RESTRICT; ALTER TABLE employee_schedule_rules ADD CONSTRAINT "FK_schedule_rules_location" FOREIGN KEY(location_id) REFERENCES locations(id) ON DELETE CASCADE; ALTER TABLE employee_schedule_breaks ADD CONSTRAINT "FK_schedule_breaks_location" FOREIGN KEY(location_id) REFERENCES locations(id) ON DELETE CASCADE; ALTER TABLE audit_logs ADD CONSTRAINT "FK_audit_location" FOREIGN KEY(location_id) REFERENCES locations(id) ON DELETE SET NULL;`,
    );
    await q.query(
      `ALTER TABLE employee_schedule_rules DROP CONSTRAINT "UQ_employee_schedule_rule"; ALTER TABLE employee_schedule_rules ADD CONSTRAINT "UQ_employee_schedule_rule" UNIQUE(tenant_id,employee_id,location_id,day_of_week,start_time_local,end_time_local); ALTER TABLE employee_schedule_breaks DROP CONSTRAINT "UQ_employee_schedule_break"; ALTER TABLE employee_schedule_breaks ADD CONSTRAINT "UQ_employee_schedule_break" UNIQUE(tenant_id,employee_id,location_id,day_of_week,start_time_local,end_time_local);`,
    );
    await q.query(
      `CREATE INDEX "IDX_bookings_location_start" ON bookings(location_id,start_at_utc); CREATE INDEX "IDX_audit_location_created" ON audit_logs(location_id,created_at DESC);`,
    );
  }
  async down(q: QueryRunner) {
    await q.query(
      `ALTER TABLE audit_logs DROP COLUMN IF EXISTS location_id; ALTER TABLE employee_schedule_breaks DROP COLUMN IF EXISTS location_id; ALTER TABLE employee_schedule_rules DROP COLUMN IF EXISTS location_id; ALTER TABLE bookings DROP COLUMN IF EXISTS location_id; ALTER TABLE services DROP COLUMN IF EXISTS image_url; ALTER TABLE services DROP COLUMN IF EXISTS image_key; ALTER TABLE services DROP COLUMN IF EXISTS icon_name;`,
    );
    await q.query(
      `ALTER TABLE employee_schedule_rules ADD CONSTRAINT "UQ_employee_schedule_rule" UNIQUE(tenant_id,employee_id,day_of_week,start_time_local,end_time_local); ALTER TABLE employee_schedule_breaks ADD CONSTRAINT "UQ_employee_schedule_break" UNIQUE(tenant_id,employee_id,day_of_week,start_time_local,end_time_local);`,
    );
    await q.query(
      `DROP TABLE IF EXISTS employee_locations; DROP TABLE IF EXISTS service_locations; DROP TABLE IF EXISTS locations;`,
    );
  }
}
