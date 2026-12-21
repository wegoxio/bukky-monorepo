import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillingAccount } from './entities/billing-account.entity';
import { BillingPlan } from './entities/plan.entity';
import { BillingPlanPrice } from './entities/plan-price.entity';
import { BillingSubscription } from './entities/subscription.entity';
import { BillingInvoice } from './entities/invoice.entity';
import { BillingInvoiceItem } from './entities/invoice-item.entity';
import { BillingPayment } from './entities/payment.entity';
import { BillingEvent } from './entities/billing-event.entity';
import { BillingNotification } from './entities/billing-notification.entity';
import { BillingService } from './billing.service';
import { BillingController } from './billing.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { RemindersModule } from '../reminders/reminders.module';
import { BillingScheduler } from './billing.scheduler';
import { AuditModule } from '../audit/audit.module';
import { BillingCoupon } from './entities/coupon.entity';
import { BillingCouponRedemption } from './entities/coupon-redemption.entity';
import { BillingDocumentStorageService } from './services/billing-document-storage.service';
import { BillingInvoicePdfService } from './services/billing-invoice-pdf.service';

@Module({
  imports: [
    forwardRef(() => NotificationsModule),
    forwardRef(() => AuditModule),
    RemindersModule,
    TypeOrmModule.forFeature([
      BillingAccount,
      BillingPlan,
      BillingPlanPrice,
      BillingSubscription,
      BillingInvoice,
      BillingInvoiceItem,
      BillingPayment,
      BillingEvent,
      BillingNotification,
      BillingCoupon,
      BillingCouponRedemption,
    ]),
  ],
  controllers: [BillingController],
  providers: [
    BillingService,
    BillingScheduler,
    BillingDocumentStorageService,
    BillingInvoicePdfService,
  ],
  exports: [TypeOrmModule, BillingService],
})
export class BillingModule {}
