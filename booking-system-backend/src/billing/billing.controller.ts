import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BillingService } from './billing.service';
import { SelectPlanDto } from './dto/select-plan.dto';
import { RecordManualPaymentDto } from './dto/record-manual-payment.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { AssignPlanDto } from './dto/assign-plan.dto';
import { ManageSubscriptionDto } from './dto/manage-subscription.dto';
import { ManualUpgradeDto } from './dto/manual-upgrade.dto';
import { CreateCouponDto, UpdateCouponDto } from './dto/coupon.dto';
import { UpdateBillingAccountDto } from './dto/update-billing-account.dto';

type CurrentJwtUser = {
  sub: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN';
  tenant_id: string | null;
};

@Controller('billing')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('plans')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  listPlans(@CurrentUser() user: CurrentJwtUser) {
    return this.billingService.listPlans(user.role === 'SUPER_ADMIN');
  }

  @Get('platform-overview')
  @Roles('SUPER_ADMIN')
  platformOverview() {
    return this.billingService.getPlatformOverview();
  }

  @Get('invoices/:invoiceId/document')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  invoiceDocument(@Param('invoiceId') invoiceId: string, @CurrentUser() user: CurrentJwtUser) {
    return this.billingService.getInvoiceDocument(invoiceId, user);
  }

  @Get('invoices/:invoiceId/pdf')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  async invoicePdf(@Param('invoiceId') invoiceId: string, @CurrentUser() user: CurrentJwtUser) {
    const result = await this.billingService.downloadInvoicePdf(invoiceId, user);
    return new StreamableFile(result.body, {
      type: 'application/pdf',
      disposition: `attachment; filename="${result.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
      length: result.body.length,
    });
  }

  @Get('coupons')
  @Roles('SUPER_ADMIN')
  listCoupons() {
    return this.billingService.listCoupons();
  }

  @Post('coupons')
  @Roles('SUPER_ADMIN')
  createCoupon(@Body() dto: CreateCouponDto) {
    return this.billingService.createCoupon(dto);
  }

  @Patch('coupons/:couponId')
  @Roles('SUPER_ADMIN')
  updateCoupon(@Param('couponId') couponId: string, @Body() dto: UpdateCouponDto) {
    return this.billingService.updateCoupon(couponId, dto);
  }

  @Patch('plans/:planId')
  @Roles('SUPER_ADMIN')
  updatePlan(@Param('planId') planId: string, @Body() dto: UpdatePlanDto) {
    return this.billingService.updatePlan(planId, dto);
  }

  @Get('me')
  @Roles('TENANT_ADMIN')
  getMine(@CurrentUser() user: CurrentJwtUser) {
    return this.billingService.getMine(user);
  }

  @Get('me/access')
  @Roles('TENANT_ADMIN')
  access(@CurrentUser() user: CurrentJwtUser) {
    return this.billingService.getAccessPolicy(user.tenant_id!);
  }

  @Post('me/select-plan')
  @Roles('TENANT_ADMIN')
  selectMine(@Body() dto: SelectPlanDto, @CurrentUser() user: CurrentJwtUser) {
    return this.billingService.selectMine(dto, user);
  }

  @Post('me/request-plan-change')
  @Roles('TENANT_ADMIN')
  requestPlanChange(@Body() dto: SelectPlanDto, @CurrentUser() user: CurrentJwtUser) {
    return this.billingService.requestPlanChange(dto, user);
  }

  @Get('tenants/:tenantId')
  @Roles('SUPER_ADMIN')
  getTenant(@Param('tenantId') tenantId: string) {
    return this.billingService.getTenantBilling(tenantId, true);
  }

  @Post('tenants/:tenantId/select-plan')
  @Roles('SUPER_ADMIN')
  selectTenant(
    @Param('tenantId') tenantId: string,
    @Body() dto: SelectPlanDto,
    @CurrentUser() user: CurrentJwtUser,
  ) {
    return this.billingService.requestPlan(tenantId, dto, user.sub);
  }

  @Post('tenants/:tenantId/assign-plan')
  @Roles('SUPER_ADMIN')
  assignTenantPlan(
    @Param('tenantId') tenantId: string,
    @Body() dto: AssignPlanDto,
    @CurrentUser() user: CurrentJwtUser,
  ) {
    return this.billingService.assignPlan(tenantId, dto, user.sub);
  }

  @Post('tenants/:tenantId/manual-payment')
  @Roles('SUPER_ADMIN')
  recordPayment(
    @Param('tenantId') tenantId: string,
    @Body() dto: RecordManualPaymentDto,
    @CurrentUser() user: CurrentJwtUser,
  ) {
    return this.billingService.recordManualPayment(tenantId, dto, user.sub);
  }

  @Post('tenants/:tenantId/manual-upgrade')
  @Roles('SUPER_ADMIN')
  manualUpgrade(
    @Param('tenantId') tenantId: string,
    @Body() dto: ManualUpgradeDto,
    @CurrentUser() user: CurrentJwtUser,
  ) {
    return this.billingService.manualUpgrade(tenantId, dto, user.sub);
  }

  @Patch('tenants/:tenantId/account')
  @Roles('SUPER_ADMIN')
  updateAccount(@Param('tenantId') tenantId: string, @Body() dto: UpdateBillingAccountDto) {
    return this.billingService.updateBillingAccount(tenantId, dto);
  }

  @Post('tenants/:tenantId/manage-subscription')
  @Roles('SUPER_ADMIN')
  manageSubscription(
    @Param('tenantId') tenantId: string,
    @Body() dto: ManageSubscriptionDto,
    @CurrentUser() user: CurrentJwtUser,
  ) {
    return this.billingService.manageSubscription(tenantId, dto, user.sub);
  }
}
