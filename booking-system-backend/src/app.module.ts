import { PaymentMethodsModule } from './payment-methods/payment-methods.module';
import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { TenantModule } from './tenant/tenant.module';
import { UsersModule } from './users/user.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { TypeOrmModule } from '@nestjs/typeorm';
import { makeTypeOrmConfig } from './database/typeorm.config';
import { AuditModule } from './audit/audit.module';
import { ServicesModule } from './services/services.module';
import { EmployeesModule } from './employees/employees.module';
import { TenantSettingsModule } from './tenant-settings/tenant-settings.module';
import { BookingsModule } from './bookings/bookings.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { RemindersModule } from './reminders/reminders.module';
import { ReportsModule } from './reports/reports.module';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { HttpPerformanceInterceptor } from './common/performance/http-performance.interceptor';
import { HealthModule } from './health/health.module';
import { CustomersModule } from './customers/customers.module';
import { BillingModule } from './billing/billing.module';
import { ApiAccessModule } from './api-access/api-access.module';
import { LocationsModule } from './locations/locations.module';
import { TenantAccessInterceptor } from './billing/tenant-access.interceptor';

@Module({
  imports: [
    AuthModule,
    TenantModule,
    UsersModule,
    AuditModule,
    ServicesModule,
    EmployeesModule,
    BookingsModule,
    DashboardModule,
    RemindersModule,
    ReportsModule,
    TenantSettingsModule,
    HealthModule,
    CustomersModule,
    BillingModule,
    PaymentMethodsModule,
    ApiAccessModule,
    LocationsModule,
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isIsolatedE2e =
          config.get<string>('NODE_ENV') === 'test' &&
          config.get<string>('E2E_DATABASE_CONFIRMATION') === 'bukky-e2e';

        return {
          // The browser suite deliberately exercises many authenticated flows in a
          // short window. Only the disposable, explicitly confirmed E2E database
          // bypasses throttling; every other environment keeps the production guard.
          skipIf: () => isIsolatedE2e,
          throttlers: [
            {
              name: 'default',
              ttl: config.get<number>('RATE_LIMIT_TTL_MS', 60_000),
              limit: config.get<number>('RATE_LIMIT_LIMIT', 120),
            },
          ],
        };
      },
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => makeTypeOrmConfig(config),
    }),
  ],
  controllers: [],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: TenantAccessInterceptor },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpPerformanceInterceptor,
    },
  ],
})
export class AppModule {}
