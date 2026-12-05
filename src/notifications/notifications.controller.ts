import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { IsArray, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PageQuery } from '../common/paging';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { NotificationsService } from './notifications.service';

class NotificationQuery extends PageQuery {
  @IsOptional() @IsIn(['true', 'false']) unread?: string;
}
class MarkReadDto {
  /** Leave out to mark everything read. */
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) ids?: string[];
}

@Controller('notifications')
export class NotificationsController {
  constructor(private notifications: NotificationsService) {}

  @Roles('SELLER') @Get() list(@CurrentUser() u: AuthUser, @Query() q: NotificationQuery) { return this.notifications.list(u, q); }
  @Roles('SELLER') @Get('unread-count') unread(@CurrentUser() u: AuthUser) { return this.notifications.unreadCount(u); }
  @Roles('SELLER') @Post('read') @HttpCode(200) read(@CurrentUser() u: AuthUser, @Body() dto: MarkReadDto) { return this.notifications.markRead(u, dto.ids); }
}
