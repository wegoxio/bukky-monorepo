import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { CurrentJwtUser } from '../auth/types';
import { BusinessSetupService } from './business-setup.service';
import {
  SetupAddressDto,
  SetupLocationDto,
  SetupProfessionalDto,
  SetupScheduleDto,
  SetupServiceDto,
} from './setup.dto';
@Controller('business-setup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('TENANT_ADMIN')
export class BusinessSetupController {
  constructor(private readonly setup: BusinessSetupService) {}
  @Get() status(@CurrentUser() user: CurrentJwtUser) {
    return this.setup.status(user);
  }
  @Put('address') address(@CurrentUser() user: CurrentJwtUser, @Body() dto: SetupAddressDto) {
    return this.setup.address(user, dto);
  }
  @Put('opening') opening(@CurrentUser() user: CurrentJwtUser, @Body() dto: SetupScheduleDto) {
    return this.setup.opening(user, dto);
  }
  @Put('location') location(@CurrentUser() user: CurrentJwtUser, @Body() dto: SetupLocationDto) {
    return this.setup.location(user, dto);
  }
  @Put('professional') professional(
    @CurrentUser() user: CurrentJwtUser,
    @Body() dto: SetupProfessionalDto,
  ) {
    return this.setup.professional(user, dto);
  }
  @Put('service') service(@CurrentUser() user: CurrentJwtUser, @Body() dto: SetupServiceDto) {
    return this.setup.service(user, dto);
  }
  @Put('payment-methods') paymentMethods(@CurrentUser() user: CurrentJwtUser) {
    return this.setup.paymentMethods(user);
  }
  @Put('schedule') schedule(@CurrentUser() user: CurrentJwtUser, @Body() dto: SetupScheduleDto) {
    return this.setup.schedule(user, dto);
  }
  @Get('preview') preview(@CurrentUser() user: CurrentJwtUser) {
    return this.setup.preview(user);
  }
  @Post('complete') complete(@CurrentUser() user: CurrentJwtUser) {
    return this.setup.finish(user);
  }
}
