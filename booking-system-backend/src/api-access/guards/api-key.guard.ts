import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { ApiAccessService } from '../api-access.service';
import { ApiKey } from '../entities/api-key.entity';

@Injectable()
export class CatalogApiKeyGuard implements CanActivate {
  constructor(
    @InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>,
    private readonly apiAccess: ApiAccessService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const raw = request.header('x-bukky-api-key')?.trim();
    const match = raw?.match(/^bky_live_([a-f0-9]{12})_[A-Za-z0-9_-]{20,}$/);
    if (!raw || !match) throw new UnauthorizedException('API key inválida.');

    const key = await this.keys
      .createQueryBuilder('key')
      .addSelect('key.key_hash')
      .where('key.prefix = :prefix', { prefix: match[1] })
      .getOne();
    if (!key || key.revoked_at || (key.expires_at && key.expires_at <= new Date())) {
      throw new UnauthorizedException('API key inválida o inactiva.');
    }

    const expected = Buffer.from(key.key_hash, 'hex');
    const received = Buffer.from(this.apiAccess.hash(raw), 'hex');
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new UnauthorizedException('API key inválida.');
    }
    if (!key.scopes.includes('catalog:read')) {
      throw new UnauthorizedException('La API key no permite leer el catálogo.');
    }

    if (key.allowed_origins.length) {
      const origin = request.header('origin');
      let normalized = '';
      try {
        normalized = origin ? this.apiAccess.normalizeOrigin(origin) : '';
      } catch {
        normalized = '';
      }
      if (!normalized || !key.allowed_origins.includes(normalized)) {
        throw new UnauthorizedException('Origen no autorizado para esta API key.');
      }
    }

    key.last_used_at = new Date();
    await this.keys.update(key.id, { last_used_at: key.last_used_at });
    return true;
  }
}
