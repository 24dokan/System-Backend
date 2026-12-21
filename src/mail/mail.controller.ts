import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { PageQuery, paging } from '../common/paging';
import { Permission, Public } from '../common/roles.decorator';
import { Throttle } from '../common/throttle';
import { PrismaService } from '../prisma/prisma.service';
import { EmailVerificationService } from './email-verification.service';
import { MailService } from './mail.service';
import { PasswordChangeService } from './password-change.service';

class VerifyDto { @IsString() @MinLength(20) @MaxLength(100) token: string; }
class TestMailDto { @IsEmail() to: string; }

@Controller('email')
export class MailController {
  constructor(private verification: EmailVerificationService, private passwords: PasswordChangeService, private mail: MailService, private prisma: PrismaService) {}

  /** Opened from the link in the email. Works for shoppers and for sellers and staff alike. */
  @Public() @Throttle(30, 15 * 60) @Post('verify') @HttpCode(200)
  verify(@Body() dto: VerifyDto) { return this.verification.verify(dto.token); }

  /** Opened from the link in the password-change email. */
  @Public() @Throttle(30, 15 * 60) @Post('confirm-password') @HttpCode(200)
  confirmPassword(@Body() dto: VerifyDto) { return this.passwords.confirm(dto.token); }

  @Permission('email.manage') @Get('status') status() { return this.mail.status(); }

  @Permission('email.manage') @Get('log')
  async log(@Query() q: PageQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const where = q.search ? { OR: [{ to: { contains: q.search, mode: 'insensitive' as const } }, { subject: { contains: q.search, mode: 'insensitive' as const } }] } : {};
    const [rows, total] = await Promise.all([
      this.prisma.emailLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset }),
      this.prisma.emailLog.count({ where }),
    ]);
    return { rows, total, page, pageSize };
  }

  /** Sends one plain message so the connection can be checked after the settings are filled in. */
  @Permission('email.manage') @Throttle(10, 15 * 60) @Post('test') @HttpCode(200)
  async test(@Body() dto: TestMailDto) {
    const status = await this.mail.send({
      to: dto.to, subject: '24Dokan test email',
      text: 'This is a test message from 24Dokan. If you can read it, email is connected.',
      html: '<p>This is a test message from 24Dokan. If you can read it, email is connected.</p>',
    }, 'TEST');
    const last = await this.prisma.emailLog.findFirst({ where: { to: dto.to, kind: 'TEST' }, orderBy: { createdAt: 'desc' } });
    return { status, error: last?.error ?? null };
  }
}
