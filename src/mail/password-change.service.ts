import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { RevokedSessions } from '../common/revoked-sessions';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import { PASSWORD_MINUTES, PASSWORD_PER_HOUR, confirmPasswordMail, hashToken, newToken, passwordChangedMail } from './mail.rules';

type Who = { kind: 'USER' | 'CUSTOMER'; id: string };

/**
 * A password change that waits for an emailed link. The new password is hashed and parked until the link is opened, so a
 * stolen session alone cannot change the password. When email is not connected the callers change it straight away
 * instead, because nobody could change a password otherwise.
 */
@Injectable()
export class PasswordChangeService {
  constructor(private prisma: PrismaService, private mail: MailService, private revoked: RevokedSessions) {}

  /** True when a confirmation email can really be sent and opened. */
  get enabled() { return this.mail.configured && !!this.mail.siteUrl; }

  async request(who: Who, newHash: string) {
    const p = who.kind === 'USER'
      ? await this.prisma.user.findUnique({ where: { id: who.id }, select: { email: true, name: true } })
      : await this.prisma.customer.findUnique({ where: { id: who.id }, select: { email: true, name: true } });
    if (!p) throw new NotFoundException('Account not found');
    const hourAgo = new Date(Date.now() - 3_600_000);
    if (await this.prisma.emailToken.count({ where: { email: p.email, kind: 'CONFIRM_PASSWORD', createdAt: { gt: hourAgo } } }) >= PASSWORD_PER_HOUR) {
      throw new HttpException('Too many password changes were asked for. Please try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const token = newToken();
    // Only the newest request counts.
    await this.prisma.emailToken.updateMany({ where: { email: p.email, kind: 'CONFIRM_PASSWORD', usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.emailToken.create({
      data: { kind: 'CONFIRM_PASSWORD', email: p.email, userId: who.kind === 'USER' ? who.id : null, customerId: who.kind === 'CUSTOMER' ? who.id : null, tokenHash: hashToken(token), payload: newHash, expiresAt: new Date(Date.now() + PASSWORD_MINUTES * 60_000) },
    });
    const status = await this.mail.send(confirmPasswordMail(p.email, p.name, `${this.mail.siteUrl}/confirm-password?token=${encodeURIComponent(token)}`), 'CONFIRM_PASSWORD');
    // If the message could not even be handed over, do not leave the person waiting for nothing.
    if (status !== 'SENT') throw new HttpException('We could not send the confirmation email. Your password was not changed. Please try again later.', HttpStatus.BAD_GATEWAY);
    return { pending: true as const, email: p.email };
  }

  async confirm(token: string) {
    const row = await this.prisma.emailToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!row || row.kind !== 'CONFIRM_PASSWORD' || row.usedAt || row.expiresAt < new Date() || !row.payload) {
      throw new BadRequestException('This link has expired or was already used. Change your password again to get a new one.');
    }
    const data = { passwordHash: row.payload, tokenVersion: { increment: 1 } };
    // The address must still be the one the request came from.
    const done = row.userId
      ? await this.prisma.user.updateMany({ where: { id: row.userId, email: row.email }, data })
      : await this.prisma.customer.updateMany({ where: { id: row.customerId ?? '', email: row.email }, data });
    if (!done.count) throw new BadRequestException('This link no longer matches your account. Change your password again to get a new one.');
    await this.prisma.emailToken.update({ where: { id: row.id }, data: { usedAt: new Date(), payload: null } });
    // Every device is signed out, the same as a direct change.
    this.revoked.revoke(row.userId ?? row.customerId ?? '');
    const who = row.userId
      ? await this.prisma.user.findUnique({ where: { id: row.userId }, select: { name: true } })
      : await this.prisma.customer.findUnique({ where: { id: row.customerId ?? '' }, select: { name: true } });
    await this.mail.send(passwordChangedMail(row.email, who?.name), 'PASSWORD_CHANGED');
    return { ok: true, audience: row.userId ? 'STAFF' : 'SHOPPER' };
  }
}
