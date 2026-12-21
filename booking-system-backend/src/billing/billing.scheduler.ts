import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { PostgresAdvisoryLockService } from '../reminders/postgres-advisory-lock.service';
import { BillingService } from './billing.service';

const JOB = 'billing-lifecycle';

@Injectable()
export class BillingScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingScheduler.name);
  constructor(
    private readonly billing: BillingService,
    private readonly config: ConfigService,
    private readonly registry: SchedulerRegistry,
    private readonly lock: PostgresAdvisoryLockService,
  ) {}

  onModuleInit() {
    const role = this.config.get<string>('APP_ROLE', 'all');
    if (role === 'api' || !this.config.get<boolean>('BILLING_SCHEDULER_ENABLED', true)) return;
    const job = new CronJob(
      this.config.get<string>('BILLING_LIFECYCLE_CRON', '0 15 * * * *'),
      () => void this.run(),
      null,
      false,
      this.config.get<string>('BILLING_TIMEZONE', 'America/Caracas'),
    );
    this.registry.addCronJob(JOB, job);
    job.start();
  }

  onModuleDestroy() {
    if (!this.registry.doesExist('cron', JOB)) return;
    void this.registry.getCronJob(JOB).stop();
    this.registry.deleteCronJob(JOB);
  }

  async run() {
    try {
      await this.lock.runWithLock('bukky:billing:lifecycle', async () => {
        await this.billing.processLifecycleBatch();
        await this.billing.dispatchBillingNotifications();
      });
    } catch (error) {
      this.logger.error(`Billing lifecycle failed: ${String(error)}`);
    }
  }
}
