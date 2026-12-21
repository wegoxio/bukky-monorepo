import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('ready')
  async ready() {
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'ok', database: 'available' };
    } catch {
      throw new ServiceUnavailableException('El servicio todavía no está disponible.');
    }
  }

  @Get()
  check() {
    return {
      status: 'ok',
      service: 'bukky-backend',
      timestamp: new Date().toISOString(),
    };
  }
}
