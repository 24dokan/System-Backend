/**
 * How many requests one caller may make. Stops one person, or one script, from flattening the server.
 * Written with the attempt limiter already in this project, so the app needs no extra package.
 *
 * Counts are kept in memory, which is enough for a single server. Behind more than one server each
 * one counts on its own, so the real limit is the number below times the number of servers.
 */
import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AttemptLimiter } from './attempt-limiter';

export const THROTTLE_KEY = 'throttle';
export const NO_THROTTLE_KEY = 'noThrottle';

export interface ThrottleRule {
  /** Requests allowed in the window. */
  limit: number;
  /** Length of the window in seconds. */
  seconds: number;
}

/** Tighter limit for one route, e.g. @Throttle(10, 60) for ten a minute. */
export const Throttle = (limit: number, seconds: number) => SetMetadata(THROTTLE_KEY, { limit, seconds } as ThrottleRule);

/** No limit at all, for things a dashboard polls. */
export const NoThrottle = () => SetMetadata(NO_THROTTLE_KEY, true);

/** Generous, so normal use of the admin screens is never interrupted. */
export const DEFAULT_RULE: ThrottleRule = { limit: 600, seconds: 60 };

/** Caller identity: the logged-in person if we know them, otherwise the network address. */
export function callerKey(req: { user?: { id?: string }; ip?: string; headers?: Record<string, unknown> }): string {
  if (req.user?.id) return `u:${req.user.id}`;
  const forwarded = req.headers?.['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : typeof forwarded === 'string' ? forwarded.split(',')[0] : undefined;
  return `ip:${(first ?? req.ip ?? 'unknown').toString().trim()}`;
}

@Injectable()
export class ThrottleGuard implements CanActivate {
  /** One limiter per window length, because a limiter has a single window. */
  private limiters = new Map<number, AttemptLimiter>();

  constructor(private reflector: Reflector) {}

  private limiterFor(rule: ThrottleRule): AttemptLimiter {
    const existing = this.limiters.get(rule.seconds);
    if (existing) return existing;
    const made = new AttemptLimiter(rule.limit, rule.seconds * 1000);
    this.limiters.set(rule.seconds, made);
    return made;
  }

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    if (this.reflector.getAllAndOverride<boolean>(NO_THROTTLE_KEY, [ctx.getHandler(), ctx.getClass()])) return true;

    const rule = this.reflector.getAllAndOverride<ThrottleRule>(THROTTLE_KEY, [ctx.getHandler(), ctx.getClass()]) ?? DEFAULT_RULE;
    const req = ctx.switchToHttp().getRequest();
    // The route is part of the key, so a tight limit on one route does not eat the allowance of another.
    const route = rule === DEFAULT_RULE ? 'all' : `${req.method}:${req.route?.path ?? req.path}`;
    const limiter = this.limiterFor(rule);
    if (limiter.allowed(`${route}|${callerKey(req)}`, rule.limit)) return true;
    throw new HttpException(
      { statusCode: HttpStatus.TOO_MANY_REQUESTS, message: 'Too many requests. Please wait a moment and try again.' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
