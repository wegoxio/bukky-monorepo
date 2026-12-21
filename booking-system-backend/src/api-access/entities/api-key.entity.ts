import { BaseEntity } from '../../common/entities/base.entity';
import { Column, Entity, Index } from 'typeorm';

@Entity('api_keys')
export class ApiKey extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 500 })
  note: string;

  @Index('UQ_api_keys_prefix', { unique: true })
  @Column({ type: 'varchar', length: 32 })
  prefix: string;

  @Column({ type: 'varchar', length: 64, select: false })
  key_hash: string;

  @Column({ type: 'jsonb', default: () => '\'["catalog:read"]\'::jsonb' })
  scopes: string[];

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  allowed_origins: string[];

  @Column({ type: 'timestamptz', nullable: true })
  expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  revoked_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  last_used_at: Date | null;

  @Column({ type: 'uuid', nullable: true })
  created_by_user_id: string | null;
}
