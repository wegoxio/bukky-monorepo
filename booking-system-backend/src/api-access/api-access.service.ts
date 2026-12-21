import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { ApiKey } from './entities/api-key.entity';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class ApiAccessService {
  constructor(
    @InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.keys.find({ order: { created_at: 'DESC' } });
  }

  async create(dto: CreateApiKeyDto, userId: string) {
    const prefix = randomBytes(6).toString('hex');
    const secret = `bky_live_${prefix}_${randomBytes(32).toString('base64url')}`;
    const entity = this.keys.create({
      name: dto.name.trim(),
      note: dto.note.trim(),
      prefix,
      key_hash: this.hash(secret),
      scopes: ['catalog:read'],
      allowed_origins: (dto.allowed_origins ?? []).map((origin) => this.normalizeOrigin(origin)),
      expires_at: dto.expires_at ? new Date(dto.expires_at) : null,
      revoked_at: null,
      last_used_at: null,
      created_by_user_id: userId,
    });
    const saved = await this.keys.save(entity);
    await this.audit.log({
      actor_user_id: userId,
      tenant_id: null,
      action: 'API_KEY_CREATED',
      message: `API key "${saved.name}" creada para acceso al catálogo.`,
      entity: 'api_key',
      entity_id: saved.id,
      metadata: {
        prefix: saved.prefix,
        scopes: saved.scopes,
        allowed_origins: saved.allowed_origins,
      },
    });
    const { key_hash: _keyHash, ...safe } = saved;
    void _keyHash;
    return { ...safe, secret };
  }

  async revoke(id: string, userId: string) {
    const key = await this.keys.findOneBy({ id });
    if (!key) throw new NotFoundException('API key no encontrada.');
    if (!key.revoked_at) {
      key.revoked_at = new Date();
      await this.keys.save(key);
      await this.audit.log({
        actor_user_id: userId,
        tenant_id: null,
        action: 'API_KEY_REVOKED',
        message: `API key "${key.name}" revocada.`,
        entity: 'api_key',
        entity_id: key.id,
        metadata: { prefix: key.prefix },
      });
    }
    return key;
  }

  hash(value: string) {
    return createHash('sha256').update(value).digest('hex');
  }

  normalizeOrigin(value: string) {
    const url = new URL(value);
    return url.origin.toLowerCase();
  }
}
