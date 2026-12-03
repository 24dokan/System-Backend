import { Controller, Get, Query } from '@nestjs/common';
import { IsISO8601, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PageQuery } from '../common/paging';
import { Permission } from '../common/roles.decorator';
import { AuditService } from './audit.service';

class AuditQueryDto extends PageQuery {
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsIn(['POST', 'PUT', 'PATCH', 'DELETE']) method?: string;
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
}

/** Read-only. There is no route that changes or removes an audit row, by design. */
@Controller('audit')
export class AuditController {
  constructor(private audit: AuditService) {}

  @Permission('audit.view') @Get()
  list(@Query() q: AuditQueryDto) {
    return this.audit.list(q);
  }
}
