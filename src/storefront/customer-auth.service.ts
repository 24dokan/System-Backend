import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AttemptLimiter } from '../common/attempt-limiter';
import { RevokedSessions } from '../common/revoked-sessions';
import { normaliseEmail } from '../customers/customers.rules';
import { EmailVerificationService } from '../mail/email-verification.service';
import { PasswordChangeService } from '../mail/password-change.service';
import { PrismaService } from '../prisma/prisma.service';
import { AddressDto, ChangePasswordDto, LoginDto, RegisterDto, UpdateMeDto } from './dto/storefront.dto';

const MAX_ADDRESSES = 10;

@Injectable()
export class CustomerAuthService {
  // 10 tries per email and 20 per network address in 15 minutes. An office can share one address.
  private limiter = new AttemptLimiter(10, 15 * 60_000);
  private readonly PER_EMAIL = 10;
  private readonly PER_IP = 20;
  constructor(private prisma: PrismaService, private jwt: JwtService, private config: ConfigService, private revoked: RevokedSessions, private verification: EmailVerificationService, private passwords: PasswordChangeService) {}

  async register(dto: RegisterDto, ip: string) {
    if (!this.limiter.allowed(`reg:${ip}`, this.PER_EMAIL)) throw new ForbiddenException('Too many attempts. Please wait a few minutes.');
    const email = normaliseEmail(dto.email);
    if (await this.prisma.customer.findUnique({ where: { email } })) {
      // Accounts added by staff have no password. We cannot prove who owns the email, so we do not let anyone claim it here.
      throw new ConflictException('This email is already registered. Please log in, or contact support if you cannot.');
    }
    const c = await this.prisma.customer.create({ data: { email, name: dto.name.trim(), phone: dto.phone?.trim() || null, passwordHash: await argon2.hash(dto.password), marketingOptIn: dto.marketingOptIn ?? false, lastSeenAt: new Date() } });
    if (c.marketingOptIn) await this.syncSubscription(c.id, c.email, c.name, true);
    this.verification.sendQuietly({ kind: 'CUSTOMER', id: c.id });
    return this.tokens(c.id, c.tokenVersion);
  }

  async login(dto: LoginDto, ip: string) {
    const email = normaliseEmail(dto.email);
    if (!this.limiter.allowed(`login:${email}`, this.PER_EMAIL) || !this.limiter.allowed(`ip:${ip}`, this.PER_IP)) throw new ForbiddenException('Too many attempts. Please wait a few minutes.');
    const c = await this.prisma.customer.findUnique({ where: { email } });
    // One message for every failure, so nobody can find out which emails are registered.
    if (!c || !c.isActive || !c.passwordHash || !(await argon2.verify(c.passwordHash, dto.password))) throw new UnauthorizedException('Wrong email or password');
    this.limiter.reset(`login:${email}`);
    await this.prisma.customer.update({ where: { id: c.id }, data: { lastSeenAt: new Date() } });
    return this.tokens(c.id, c.tokenVersion);
  }

  /** The token comes from the cookie the page cannot read, so it may be missing altogether. */
  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw new UnauthorizedException('Please log in again');
    try {
      const p = await this.jwt.verifyAsync(refreshToken, { secret: this.config.getOrThrow('JWT_REFRESH_SECRET') });
      if (p.role !== 'CUSTOMER') throw new Error();
      const c = await this.prisma.customer.findUnique({ where: { id: p.sub } });
      if (!c || !c.isActive) throw new Error();
      // Signed out or password changed: every older token stops working.
      if ((p.ver ?? 0) !== c.tokenVersion) throw new Error();
      return this.tokens(c.id, c.tokenVersion);
    } catch { throw new UnauthorizedException('Please log in again'); }
  }

  /** Signing out ends every session of this shopper, on every device. */
  async logout(customerId: string) {
    await this.prisma.customer.update({ where: { id: customerId }, data: { tokenVersion: { increment: 1 } } });
    // tokenVersion stops the refresh token; this stops the access token too, instead of waiting for it to expire.
    this.revoked.revoke(customerId);
    return { ok: true };
  }

  private async tokens(customerId: string, tokenVersion = 0) {
    const payload = { sub: customerId, role: 'CUSTOMER', sellerId: null, ver: tokenVersion };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, { secret: this.config.getOrThrow('JWT_ACCESS_SECRET'), expiresIn: this.config.get('JWT_ACCESS_TTL', '15m') }),
      this.jwt.signAsync(payload, { secret: this.config.getOrThrow('JWT_REFRESH_SECRET'), expiresIn: this.config.get('JWT_REFRESH_TTL', '7d') }),
    ]);
    return { accessToken, refreshToken };
  }

  // ---------- profile ----------
  async me(id: string) {
    const c = await this.prisma.customer.findUnique({ where: { id }, include: { addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } } });
    if (!c || !c.isActive) throw new UnauthorizedException();
    const { passwordHash, emailVerifiedAt, ...rest } = c;
    return { ...rest, emailVerified: !!emailVerifiedAt || !(this.config.get('MAIL_HOST') && this.config.get('PUBLIC_WEB_URL')) };
  }

  resendVerification(id: string) { return this.verification.send({ kind: 'CUSTOMER', id }, { strict: true }); }

  async update(id: string, dto: UpdateMeDto) {
    const c = await this.prisma.customer.update({ where: { id }, data: { ...(dto.name ? { name: dto.name.trim() } : {}), ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}), ...(dto.marketingOptIn !== undefined ? { marketingOptIn: dto.marketingOptIn } : {}) } });
    if (dto.marketingOptIn !== undefined) await this.syncSubscription(c.id, c.email, c.name, dto.marketingOptIn);
    return this.me(id);
  }

  async changePassword(id: string, dto: ChangePasswordDto) {
    if (!this.limiter.allowed(`pw:${id}`, this.PER_EMAIL)) throw new ForbiddenException('Too many attempts. Please wait a few minutes.');
    const c = await this.prisma.customer.findUnique({ where: { id } });
    if (!c?.passwordHash || !(await argon2.verify(c.passwordHash, dto.current))) throw new BadRequestException('Your current password is not right');
    const newHash = await argon2.hash(dto.password);
    // With email connected the change waits for the emailed link; the old password stays until then.
    if (this.passwords.enabled) {
      const r = await this.passwords.request({ kind: 'CUSTOMER', id }, newHash);
      this.limiter.reset(`pw:${id}`);
      return { pending: true, email: r.email };
    }
    // Changing the password signs the other devices out, which is the point of changing it.
    await this.prisma.customer.update({ where: { id }, data: { passwordHash: newHash, tokenVersion: { increment: 1 } } });
    this.revoked.revoke(id);
    this.limiter.reset(`pw:${id}`);
    return { pending: false };
  }

  private async syncSubscription(customerId: string, email: string, name: string, on: boolean) {
    const have = await this.prisma.subscriber.findUnique({ where: { email } });
    if (on) {
      if (!have) await this.prisma.subscriber.create({ data: { email, name, customerId, source: 'account' } });
      else if (have.status === 'UNSUBSCRIBED') await this.prisma.subscriber.update({ where: { email }, data: { status: 'SUBSCRIBED', unsubscribedAt: null } });
    } else if (have?.status === 'SUBSCRIBED') await this.prisma.subscriber.update({ where: { email }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: new Date() } });
  }

  // ---------- address book ----------
  async addAddress(customerId: string, dto: AddressDto) {
    const count = await this.prisma.customerAddress.count({ where: { customerId } });
    if (count >= MAX_ADDRESSES) throw new BadRequestException(`You can save up to ${MAX_ADDRESSES} addresses`);
    const makeDefault = dto.isDefault || count === 0;
    return this.prisma.$transaction(async (tx) => {
      if (makeDefault) await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
      return tx.customerAddress.create({ data: { ...dto, customerId, isDefault: makeDefault } });
    });
  }

  async updateAddress(customerId: string, id: string, dto: AddressDto) {
    await this.own(customerId, id);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
      return tx.customerAddress.update({ where: { id }, data: dto });
    });
  }

  async deleteAddress(customerId: string, id: string) {
    const a = await this.own(customerId, id);
    await this.prisma.customerAddress.delete({ where: { id } });
    if (a.isDefault) {
      const next = await this.prisma.customerAddress.findFirst({ where: { customerId }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  }

  private async own(customerId: string, id: string) {
    const a = await this.prisma.customerAddress.findUnique({ where: { id } });
    if (!a || a.customerId !== customerId) throw new NotFoundException('Address not found');
    return a;
  }
}
