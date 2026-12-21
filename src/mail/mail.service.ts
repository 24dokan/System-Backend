import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Mail, bareAddress, buildMime, isMailAddress } from './mail.rules';
import { sendSmtp } from './smtp';

/**
 * Sends email through any SMTP account (Resend, Postmark, Amazon SES, a mailbox at your domain...). It is set up with
 * MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASS and MAIL_FROM in the server's settings. Until MAIL_HOST is set, nothing is
 * sent: each message is written to the sent-email list as "not sent", so the rest of the system works unchanged.
 */
@Injectable()
export class MailService {
  private log = new Logger('Mail');
  constructor(private prisma: PrismaService, private config: ConfigService) {}

  get configured() { return !!this.config.get<string>('MAIL_HOST'); }
  get from() { return this.config.get<string>('MAIL_FROM') || '24Dokan <no-reply@24dokan.com>'; }
  /** The address of this site, used to build links in emails (for example https://app.24dokan.com/exporters). */
  get siteUrl() { return (this.config.get<string>('PUBLIC_WEB_URL') || '').replace(/\/+$/, ''); }

  status() {
    return { configured: this.configured, from: this.from, host: this.config.get('MAIL_HOST') || null, siteUrl: this.siteUrl || null };
  }

  /** Never throws: a failed email must not break signing up or placing an order. The outcome is in the sent-email list. */
  async send(mail: Mail, kind: string): Promise<'SENT' | 'FAILED' | 'LOGGED'> {
    const row = (status: 'SENT' | 'FAILED' | 'LOGGED', error?: string) => this.prisma.emailLog.create({ data: { to: mail.to.slice(0, 254), subject: mail.subject.slice(0, 300), kind, status, error: error?.slice(0, 500) } }).catch(() => undefined);
    if (!isMailAddress(mail.to)) { await row('FAILED', 'Not a valid address'); return 'FAILED'; }
    if (!this.configured) {
      if (this.config.get('NODE_ENV') !== 'production') this.log.log(`Email not connected. Would send "${mail.subject}" to ${mail.to}:\n${mail.text}`);
      await row('LOGGED', 'Email is not connected yet');
      return 'LOGGED';
    }
    try {
      const port = Number(this.config.get('MAIL_PORT') || 587);
      const secure = (this.config.get<string>('MAIL_SECURE') ?? (port === 465 ? 'true' : 'false')) === 'true';
      await sendSmtp(
        { host: this.config.getOrThrow('MAIL_HOST'), port, secure, user: this.config.get('MAIL_USER') || undefined, pass: this.config.get('MAIL_PASS') || undefined },
        bareAddress(this.from), mail.to, buildMime(this.from, mail, randomUUID()),
      );
      await row('SENT');
      return 'SENT';
    } catch (e: any) {
      this.log.warn(`Sending "${mail.subject}" failed: ${e?.message}`);
      await row('FAILED', e?.message || 'Sending failed');
      return 'FAILED';
    }
  }
}
