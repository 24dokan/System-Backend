import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Permission, Roles } from '../common/roles.decorator';
import { CreateMemberDto, MemberPasswordDto, UpdateMemberDto } from './dto/team.dto';
import { TeamService } from './team.service';

@Controller()
export class TeamController {
  constructor(private team: TeamService) {}

  @Roles('SELLER') @Get('team') list(@CurrentUser() u: AuthUser) { return this.team.list(u); }
  @Roles('SELLER') @Post('team') create(@CurrentUser() u: AuthUser, @Body() dto: CreateMemberDto) { return this.team.create(u, dto); }
  @Roles('SELLER') @Patch('team/:id') update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMemberDto) { return this.team.update(u, id, dto); }
  @Roles('SELLER') @Post('team/:id/password') @HttpCode(200)
  password(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberPasswordDto) { return this.team.setPassword(u, id, dto.password); }

  /** Administrators see who can log in to a store. */
  @Permission('sellers.view') @Get('sellers/:id/team') forSeller(@Param('id', ParseUUIDPipe) id: string) { return this.team.forSeller(id); }
}
