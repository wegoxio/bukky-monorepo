import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { CurrentJwtUser } from '../auth/types';
import { EmailPreviewQueryDto } from './dto/email-preview.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth('access-token')
@Controller('notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('email-preview')
  @Roles('TENANT_ADMIN', 'SUPER_ADMIN')
  previewEmail(@Query() dto: EmailPreviewQueryDto, @CurrentUser() currentUser: CurrentJwtUser) {
    return this.notificationsService.buildEmailPreview(dto, currentUser);
  }
}
