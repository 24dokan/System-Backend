import { Body, Controller, Get, HttpCode, Ip, Post, Req, Res } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { CustomerArea, Public } from '../common/roles.decorator';
import { Throttle } from '../common/throttle';
import { STAFF_REFRESH_COOKIE, appendCookie, clearRefreshCookie, readCookie, refreshCookie, ttlSeconds } from '../common/cookies';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { AuthService } from './auth.service';
import {
  ChangeOwnPasswordDto, ConfirmTwoFactorDto, BecomeSellerDto, LoginDto, RefreshDto, StartTwoFactorDto, StopTwoFactorDto,
} from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private config: ConfigService) {}

  /**
   * The refresh token goes into a cookie the page cannot read, so a cross-site scripting bug
   * cannot walk off with a seven day login. The access token is returned in the body, where the
   * app keeps it in memory only.
   */
  private handOver(res: Response, tokens: { accessToken: string; refreshToken: string }) {
    appendCookie(res, refreshCookie(STAFF_REFRESH_COOKIE, tokens.refreshToken, {
      secure: this.config.get('NODE_ENV') === 'production',
      maxAgeSeconds: ttlSeconds(this.config.get('JWT_REFRESH_TTL'), 7 * 24 * 60 * 60),
    }));
    // The refresh token is also returned, for scripts and mobile apps that have no cookie jar.
    return tokens;
  }

  @Public() @Throttle(20, 15 * 60) @Post('login') @HttpCode(200)
  @ApiOperation({ summary: 'Sign in. Accounts with two-step login answer 401 with twoFactorRequired until a code is sent.' })
  async login(@Body() dto: LoginDto, @Ip() ip: string, @Res({ passthrough: true }) res: Response) {
    return this.handOver(res, await this.auth.login(dto, ip));
  }

  @Public() @Throttle(60, 15 * 60) @Post('refresh') @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req, STAFF_REFRESH_COOKIE) ?? dto.refreshToken;
    return this.handOver(res, await this.auth.refresh(token));
  }

  /** Signs this person out everywhere. Access tokens already handed out stop working when they expire, within 15 minutes. */
  @Post('logout') @HttpCode(200)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    appendCookie(res, clearRefreshCookie(STAFF_REFRESH_COOKIE, { secure: this.config.get('NODE_ENV') === 'production' }));
    return this.auth.logout(user.id);
  }

  @Throttle(10, 15 * 60) @Post('resend-verification') @HttpCode(200)
  resendVerification(@CurrentUser() user: AuthUser) { return this.auth.resendVerification(user.id); }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @Throttle(10, 15 * 60) @Post('change-password') @HttpCode(200)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangeOwnPasswordDto) {
    return this.auth.changeOwnPassword(user.id, dto);
  }

  // ---------- two-step login ----------

  @Get('two-factor')
  twoFactor(@CurrentUser() user: AuthUser) {
    return this.auth.twoFactorStatus(user.id);
  }

  @Throttle(10, 15 * 60) @Post('two-factor/start')
  @ApiOperation({ summary: 'Returns a secret and an otpauth:// link to show as a QR code. Nothing changes until a code is confirmed.' })
  startTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: StartTwoFactorDto) {
    return this.auth.startTwoFactor(user.id, dto.password);
  }

  @Throttle(10, 15 * 60) @Post('two-factor/confirm') @HttpCode(200)
  @ApiOperation({ summary: 'Switches two-step login on. Returns the recovery codes once; they are not shown again.' })
  confirmTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: ConfirmTwoFactorDto) {
    return this.auth.confirmTwoFactor(user.id, dto);
  }

  @Throttle(10, 15 * 60) @Post('two-factor/stop') @HttpCode(200)
  stopTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: StopTwoFactorDto) {
    return this.auth.stopTwoFactor(user.id, dto);
  }
}

/**
 * A signed-in shopper applies to sell. Only shopper tokens work here, so an account (with a confirmed email) always comes first.
 * The answer carries a seller session, so the sign-up screen carries on straight to choosing a package.
 */
@CustomerArea()
@Controller('store')
export class SellerApplicationController {
  constructor(private auth: AuthService, private config: ConfigService) {}

  @Throttle(5, 15 * 60) @Post('become-seller') @HttpCode(200)
  async apply(@CurrentUser() u: { id: string }, @Body() dto: BecomeSellerDto, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.applyAsSeller(u.id, dto);
    appendCookie(res, refreshCookie(STAFF_REFRESH_COOKIE, tokens.refreshToken, {
      secure: this.config.get('NODE_ENV') === 'production',
      maxAgeSeconds: ttlSeconds(this.config.get('JWT_REFRESH_TTL'), 7 * 24 * 60 * 60),
    }));
    return tokens;
  }
}
