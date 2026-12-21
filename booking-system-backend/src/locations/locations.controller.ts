import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UpdateLocationAssignmentsDto } from './dto/update-location-assignments.dto';
import { UpsertLocationDto } from './dto/upsert-location.dto';
import { LocationsService } from './locations.service';
type User = { sub: string; role: 'SUPER_ADMIN' | 'TENANT_ADMIN'; tenant_id: string | null };
@Controller('locations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'TENANT_ADMIN')
export class LocationsController {
  constructor(private s: LocationsService) {}
  @Get() list(@CurrentUser() u: User, @Query('tenant_id') t?: string) {
    return this.s.list(u, t);
  }
  @Get(':id/assignments') assignments(
    @Param('id') id: string,
    @CurrentUser() u: User,
    @Query('tenant_id') t?: string,
  ) {
    return this.s.getAssignments(id, u, t);
  }
  @Put(':id/assignments') updateAssignments(
    @Param('id') id: string,
    @Body() d: UpdateLocationAssignmentsDto,
    @CurrentUser() u: User,
    @Query('tenant_id') t?: string,
  ) {
    return this.s.updateAssignments(id, d, u, t);
  }
  @Get(':id') find(
    @Param('id') id: string,
    @CurrentUser() u: User,
    @Query('tenant_id') t?: string,
  ) {
    return this.s.find(id, u, t);
  }
  @Post() create(
    @Body() d: UpsertLocationDto,
    @CurrentUser() u: User,
    @Query('tenant_id') t?: string,
  ) {
    return this.s.create(d, u, t);
  }
  @Patch(':id') update(
    @Param('id') id: string,
    @Body() d: UpsertLocationDto,
    @CurrentUser() u: User,
    @Query('tenant_id') t?: string,
  ) {
    return this.s.update(id, d, u, t);
  }
}
