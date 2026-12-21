import { OperatingModelService } from './operating-model.service';
import { ChangeOperatingModelDto } from './dto/change-operating-model.dto';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantService } from './tenant.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

type CurrentJwtUser = {
  sub: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN';
  tenant_id: string | null;
};

@ApiTags('Tenants')
@ApiBearerAuth('access-token')
@Controller('tenant')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TenantController {
  constructor(
    private readonly tenantService: TenantService,
    private readonly operatingModel: OperatingModelService,
  ) {}

  @Get(':id/operating-model')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  operatingOptions(@Param('id') id: string, @CurrentUser() actor: CurrentJwtUser) {
    return this.operatingModel.options(id, actor);
  }

  @Patch(':id/operating-model')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  changeOperatingModel(
    @Param('id') id: string,
    @Body() dto: ChangeOperatingModelDto,
    @CurrentUser() actor: CurrentJwtUser,
  ) {
    return this.operatingModel.change(id, dto, actor);
  }

  @Get('me')
  @Roles('TENANT_ADMIN')
  findCurrentTenant(@CurrentUser() currentUser: CurrentJwtUser) {
    return this.tenantService.findCurrentTenant(currentUser);
  }

  @Patch('me')
  @Roles('TENANT_ADMIN')
  updateCurrentTenant(@Body() data: UpdateTenantDto, @CurrentUser() currentUser: CurrentJwtUser) {
    return this.tenantService.updateCurrentTenant(data, currentUser);
  }

  @Roles('SUPER_ADMIN')
  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.tenantService.findAll(query);
  }

  @Roles('SUPER_ADMIN')
  @Get(':id/overview')
  findBusinessOverview(@Param('id') id: string) {
    return this.tenantService.findBusinessOverview(id);
  }

  @Roles('SUPER_ADMIN')
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.tenantService.findOne(id);
  }

  @Roles('SUPER_ADMIN')
  @Post()
  create(@Body() data: CreateTenantDto, @CurrentUser() currentUser: CurrentJwtUser) {
    return this.tenantService.create(data, currentUser);
  }

  @Roles('SUPER_ADMIN')
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() data: UpdateTenantDto,
    @CurrentUser() currentUser: CurrentJwtUser,
  ) {
    return this.tenantService.update(id, data, currentUser);
  }
}
