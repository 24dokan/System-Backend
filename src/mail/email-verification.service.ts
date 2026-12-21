import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import { VERIFY_HOURS, VERIFY_PER_HOUR, hashToken, newToken, verifyEmailMail } from './mail.rules';

type Who = { kind: 'USER' | 'CUSTOMER'; id: string };

/** Proving that an address is read by its owner: send a link, and accept it once. */
@Injectable()
export class EmailVerificationService {
  constructor(private prisma: PrismaService, private mail: MailService) {}

  private async load(who: Who) {
    return who.kind === 'USER'
      ? this.prisma.user.findUnique({ where: { id: who.id }, select: { email: true, name: true, emailVerifiedAt: true } })
      : this.prisma.customer.findUnique({ where: { id: who.id }, select: { email: true, name: true, emailVerifiedAt: true } });
  }

  /** Sends the link. Returns what happened so the page can say so; asking again for a verified address does nothing. */
  async send(who: Who, opts: { strict?: boolean } = {}) {
    const p = await this.load(who);
    if (!p) throw new NotFoundException('Account not found');
    if (p.emailVerifiedAt) return { alreadyVerified: true as const };
    if (!this.mail.siteUrl) {
      if (opts.strict) throw new ServiceUnavailableException('Email links are not set up yet. Ask the site owner to set PUBLIC_WEB_URL.');
      return { sent: false as const };
    }
    const hourAgo = new Date(Date.now() - 60 * 60_000);
    const recent = await this.prisma.emailToken.count({ where: { email: p.email, kind: 'VERIFY_EMAIL', createdAt: { gt: hourAgo } } });
    if (recent >= VERIFY_PER_HOUR) {
      if (opts.strict) throw new HttpException('A verification email was already sent a few times. Please check your inbox and spam folder, or try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);
      return { sent: false as const };
    }
    const token = newToken();
    // An older unused link stops working as soon as a newer one is sent.
    await this.prisma.emailToken.updateMany({ where: { email: p.email, kind: 'VERIFY_EMAIL', usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.emailToken.create({
      data: { kind: 'VERIFY_EMAIL', email: p.email, userId: who.kind === 'USER' ? who.id : null, customerId: who.kind === 'CUSTOMER' ? who.id : null, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + VERIFY_HOURS * 3_600_000) },
    });
    const link = `${this.mail.siteUrl}/verify-email?token=${encodeURIComponent(token)}`;
    const status = await this.mail.send(verifyEmailMail(p.email, p.name, link), 'VERIFY_EMAIL');
    return { sent: status === 'SENT', status, email: p.email };
  }

  /** Same call for sign-up flows: never throws, because signing up must work even when email does not. */
  sendQuietly(who: Who): void {
    // Runs in the background: the person signing up never waits for the mail server, and a failure cannot stop the sign-up.
    this.send(who).catch(() => { /* the sent-email list shows what went wrong */ });
  }

  async verify(token: string) {
    const row = await this.prisma.emailToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!row || row.kind !== 'VERIFY_EMAIL' || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('This link has expired or was already used. Ask for a new one from your account.');
    }
    const now = new Date();
    // The address must still be the one the link was sent to: changing it after asking starts over.
    const done = row.userId
      ? await this.prisma.user.updateMany({ where: { id: row.userId, email: row.email }, data: { emailVerifiedAt: now } })
      : await this.prisma.customer.updateMany({ where: { id: row.customerId ?? '', email: row.email }, data: { emailVerifiedAt: now } });
    if (!done.count) throw new BadRequestException('This link no longer matches your account email. Ask for a new one from your account.');
    await this.prisma.emailToken.update({ where: { id: row.id }, data: { usedAt: now } });
    return { ok: true, email: row.email, audience: row.userId ? 'STAFF' : 'SHOPPER' };
  }
}
