import { rolesRequiring2fa } from './two-factor-policy.guard';
import { loadSellerAccess } from '../team/seller-access';
import { ALL_SELLER_KEYS } from '../team/seller-permissions';
import { EmailVerificationService } from '../mail/email-verification.service';
import { PasswordChangeService } from '../mail/password-change.service';
import { cleanProfile, missingFields } from '../sellers/profile.rules';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AttemptLimiter } from '../common/attempt-limiter';
import { RevokedSessions } from '../common/revoked-sessions';
import { slugify } from '../common/slugify';
import { hashRecoveryCode, otpauthUrl, randomSecret, recoveryCodes, sameRecoveryCode, verifyTotp } from '../common/totp';
import { PermissionsService } from '../permissions/permissions.service';
import { AuthUser } from '../common/current-user.decorator';
import { ChangeOwnPasswordDto, ConfirmTwoFactorDto, LoginDto, BecomeSellerDto, StopTwoFactorDto } from './dto/auth.dto';

/** Thrown when the password was right but the account also needs a code from an authenticator app. */
export class TwoFactorRequired extends UnauthorizedException {
  constructor() {
    super({ statusCode: 401, message: 'Enter the 6 digit code from your authenticator app', twoFactorRequired: true });
  }
}

@Injectable()
export class AuthService {
  /**
   * Password guessing: 10 tries per email and 20 per network address in 15 minutes.
   * The address gets a bigger allowance because a whole office can share one.
   */
  private limiter = new AttemptLimiter(10, 15 * 60_000);
  private readonly PER_EMAIL = 10;
  private readonly PER_IP = 20;

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private perms: PermissionsService,
    private revoked: RevokedSessions,
    private verification: EmailVerificationService,
    private passwords: PasswordChangeService,
  ) {}

  /** Who is logged in, including what an administrator or staff member is allowed to do (for hiding screens). */
  async me(user: AuthUser) {
    const row = await this.prisma.user.findUnique({ where: { id: user.id }, include: { staffRole: true } });
    const access = user.role === 'ADMIN' ? await this.perms.accessFor(user.id) : null;
    return {
      ...user,
      email: row?.email,
      name: row?.name ?? null,
      staffRole: row?.staffRole?.name ?? null,
      twoFactorEnabled: row?.twoFactorEnabled ?? false,
      // True when the system makes two-step login compulsory for this role and it is not on yet.
      twoFactorRequired: !(row?.twoFactorEnabled ?? false) && rolesRequiring2fa(this.config.get<string>('REQUIRE_2FA')).includes(user.actingAdminId ? 'ADMIN' : user.role),
      // Until email sending is set up nobody can confirm an address, so nobody is asked to.
      emailVerified: !!row?.emailVerifiedAt || !(this.config.get('MAIL_HOST') && this.config.get('PUBLIC_WEB_URL')),
      // Sellers: what this login may do. Owners, and administrators working inside a store, may do everything.
      sellerPermissions: user.role === 'SELLER' ? (user.actingAdminId ? ALL_SELLER_KEYS : (await loadSellerAccess(this.prisma, user.id)).permissions) : undefined,
      superAdmin: access?.superAdmin ?? false,
      permissions: access?.permissions ?? [],
    };
  }

  /**
   * A shopper applies to sell. The shopper account must exist and, when email is working on the server, its address must be
   * confirmed. The seller login reuses the shopper's email and password, so there is nothing new to remember.
   */
  async applyAsSeller(customerId: string, dto: BecomeSellerDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer || !customer.isActive || !customer.passwordHash) throw new ForbiddenException('Create an account and sign in before applying to sell.');
    const mailWorks = !!(this.config.get('MAIL_HOST') && this.config.get('PUBLIC_WEB_URL'));
    // Until email can be sent nobody could confirm an address, so the rule waits for it rather than lock everyone out.
    if (mailWorks && !customer.emailVerifiedAt) {
      throw new ForbiddenException('Please confirm your email address before applying to sell. We sent you a link; you can ask for a new one in your account.');
    }
    const email = customer.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('This email already has a seller or staff account. Sign in with it instead.');
    }
    const base = slugify(dto.brandName);
    let slug = base;
    for (let i = 2; await this.prisma.seller.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;

    const fullName = [dto.contactFirstName, dto.contactLastName].filter(Boolean).join(' ').trim();

    // Seller starts PENDING until an Admin approves the account.
    const user = await this.prisma.$transaction(async (tx) => {
      const seller = await tx.seller.create({ data: { name: dto.brandName, slug } });
      // What the sign-up form collected, so the seller does not type it again on the profile screen.
      const extra = cleanProfile(dto.profile);
      // The form only ever sends text for these four, but the cleaner also carries yes/no answers, so read them as text.
      const text = (v: string | boolean | null | undefined) => (typeof v === 'string' ? v : null);
      const data = {
        ...extra,
        contactFirstName: dto.contactFirstName ?? text(extra.contactFirstName),
        contactLastName: dto.contactLastName ?? text(extra.contactLastName),
        contactEmail: text(extra.contactEmail) ?? email,
        contactPhone: dto.contactPhone ?? text(extra.contactPhone),
      };
      await tx.sellerProfile.create({ data: { ...data, sellerId: seller.id, completedAt: missingFields(data).length === 0 ? new Date() : null } });
      // Same address and password as the shopper account, and the address is already confirmed.
      return tx.user.create({ data: { email, passwordHash: customer.passwordHash!, role: 'SELLER', sellerId: seller.id, name: fullName || customer.name || null, emailVerifiedAt: customer.emailVerifiedAt } });
    });
    return this.issueTokens(user);
  }

  /** For the signed-in person who has not confirmed their address yet. */
  resendVerification(userId: string) { return this.verification.send({ kind: 'USER', id: userId }, { strict: true }); }

  async login(dto: LoginDto, ip = 'unknown') {
    const email = dto.email.toLowerCase();
    // Counted before anything is looked up, so guessing is slowed whether or not the email exists.
    if (!this.limiter.allowed(`login:${email}`, this.PER_EMAIL) || !this.limiter.allowed(`loginip:${ip}`, this.PER_IP)) {
      throw new ForbiddenException('Too many sign-in attempts. Please wait 15 minutes and try again.');
    }
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Same error for unknown email and wrong password.
    if (!user || !user.isActive || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.twoFactorEnabled) await this.checkSecondStep(user, dto);
    this.limiter.reset(`login:${email}`);
    return this.issueTokens(user);
  }

  /** The second step of login: a code from the authenticator app, or one printed recovery code. */
  private async checkSecondStep(user: User, dto: LoginDto) {
    if (dto.recoveryCode) {
      const used = await this.useRecoveryCode(user.id, dto.recoveryCode);
      if (!used) throw new UnauthorizedException('That recovery code is not right, or it has been used already');
      return;
    }
    if (!dto.code) throw new TwoFactorRequired();
    if (!user.twoFactorSecret || !verifyTotp(user.twoFactorSecret, dto.code)) {
      throw new UnauthorizedException('That code is not right. Check the app and try again.');
    }
  }

  /** Spends one recovery code. Returns false when none matched. */
  private async useRecoveryCode(userId: string, typed: string): Promise<boolean> {
    const rows = await this.prisma.twoFactorRecoveryCode.findMany({ where: { userId, usedAt: null } });
    for (const row of rows) {
      if (!sameRecoveryCode(typed, row.code)) continue;
      await this.prisma.twoFactorRecoveryCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
      return true;
    }
    return false;
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw new UnauthorizedException('Invalid refresh token');
    try {
      const payload = await this.jwt.verifyAsync(refreshToken, {
        secret: this.config.getOrThrow('JWT_REFRESH_SECRET'),
      });
      if (payload.role === 'CUSTOMER') throw new Error();
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.isActive) throw new Error();
      // Signed out, password changed, or two-step login switched on or off: every older token stops working.
      if ((payload.ver ?? 0) !== user.tokenVersion) throw new Error();
      return this.issueTokens(user);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  /** Signing out ends every session of this person, on every device. */
  async logout(userId: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
    // tokenVersion stops the refresh token; this stops the access token too, instead of waiting for it to expire.
    this.revoked.revoke(userId);
    return { ok: true };
  }

  async changeOwnPassword(userId: string, dto: ChangeOwnPasswordDto) {
    if (!this.limiter.allowed(`pw:${userId}`, this.PER_EMAIL)) throw new ForbiddenException('Too many attempts. Please wait 15 minutes.');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await argon2.verify(user.passwordHash, dto.current))) throw new BadRequestException('Your current password is not right');
    const newHash = await argon2.hash(dto.password);
    // With email connected the change waits for the emailed link; the old password stays until then.
    if (this.passwords.enabled) {
      const r = await this.passwords.request({ kind: 'USER', id: userId }, newHash);
      this.limiter.reset(`pw:${userId}`);
      return { ok: true, pending: true, email: r.email };
    }
    // Changing the password signs the other devices out, which is the point of changing it.
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
    });
    this.revoked.revoke(userId);
    this.limiter.reset(`pw:${userId}`);
    return { ok: true };
  }

  // ---------- two-step login ----------

  /** Step one: makes a secret and returns it for the person to scan. Nothing changes until they confirm a code. */
  async startTwoFactor(userId: string, password: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await argon2.verify(user.passwordHash, password))) throw new BadRequestException('Your password is not right');
    if (user.twoFactorEnabled) throw new BadRequestException('Two-step login is already on for this account');
    const secret = randomSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret } });
    return { secret, otpauthUrl: otpauthUrl(user.email, secret), digits: 6, periodSeconds: 30 };
  }

  /** Step two: the code proves the app is set up, so two-step login goes on and recovery codes come back once. */
  async confirmTwoFactor(userId: string, dto: ConfirmTwoFactorDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.twoFactorSecret) throw new BadRequestException('Start setting up two-step login first');
    if (!verifyTotp(user.twoFactorSecret, dto.code)) throw new BadRequestException('That code is not right. Check the app and try again.');
    const codes = recoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      await tx.twoFactorRecoveryCode.deleteMany({ where: { userId } });
      await tx.twoFactorRecoveryCode.createMany({ data: codes.map((code) => ({ userId, code: hashRecoveryCode(code) })) });
      // Switching it on signs the other devices out, so an old session cannot skip the new step.
      await tx.user.update({ where: { id: userId }, data: { twoFactorEnabled: true, tokenVersion: { increment: 1 } } });
    });
    this.revoked.revoke(userId);
    return { ok: true, recoveryCodes: codes };
  }

  /** Switching it off needs the password and a current code, so a borrowed screen cannot do it. */
  async stopTwoFactor(userId: string, dto: StopTwoFactorDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.twoFactorEnabled || !user.twoFactorSecret) throw new BadRequestException('Two-step login is not on for this account');
    if (rolesRequiring2fa(this.config.get<string>('REQUIRE_2FA')).includes(user.role)) throw new ForbiddenException('Two-step login is compulsory for your account, so it cannot be switched off.');
    if (!(await argon2.verify(user.passwordHash, dto.password))) throw new BadRequestException('Your password is not right');
    if (!verifyTotp(user.twoFactorSecret, dto.code)) throw new BadRequestException('That code is not right');
    await this.prisma.$transaction(async (tx) => {
      await tx.twoFactorRecoveryCode.deleteMany({ where: { userId } });
      await tx.user.update({ where: { id: userId }, data: { twoFactorEnabled: false, twoFactorSecret: null, tokenVersion: { increment: 1 } } });
    });
    this.revoked.revoke(userId);
    return { ok: true };
  }

  /** How many printed recovery codes are still unused, for the account screen. */
  async twoFactorStatus(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const unused = user.twoFactorEnabled ? await this.prisma.twoFactorRecoveryCode.count({ where: { userId, usedAt: null } }) : 0;
    return { enabled: user.twoFactorEnabled, pendingSetup: !user.twoFactorEnabled && !!user.twoFactorSecret, recoveryCodesLeft: unused };
  }

  private async issueTokens(user: User) {
    const payload = { sub: user.id, role: user.role, sellerId: user.sellerId, ver: user.tokenVersion };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.getOrThrow('JWT_ACCESS_SECRET'),
        expiresIn: this.config.get('JWT_ACCESS_TTL', '15m'),
      }),
      this.jwt.signAsync(payload, {
        secret: this.config.getOrThrow('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get('JWT_REFRESH_TTL', '7d'),
      }),
    ]);
    return { accessToken, refreshToken };
  }
}
