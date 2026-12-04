import { Injectable } from '@nestjs/common';

/**
 * Makes signing out take effect at once.
 *
 * Raising tokenVersion stops a refresh token straight away, but an access token already handed out
 * would keep working until it expired, which is up to 15 minutes. So when someone signs out, changes
 * their password, or turns two-step login on or off, the moment is noted here and the guard turns
 * away any access token issued before it.
 *
 * Kept in memory. A restart clears it, and behind more than one server each one knows only its own,
 * so this is a quick improvement on top of tokenVersion rather than a replacement for it: the token
 * still expires on its own within JWT_ACCESS_TTL.
 */
@Injectable()
export class RevokedSessions {
  /** user or customer id, to the second their tokens stopped counting. */
  private cutoff = new Map<string, number>();
  private lastSweep = 0;

  /**
   * Longest an access token can live. Anything older than this is expired anyway, so it can be
   * forgotten. A plain property rather than a constructor argument, because Nest reads a
   * constructor as a list of things to inject and would try to find a provider for a number.
   */
  keepSeconds = 24 * 60 * 60;

  /** Called when sessions should end. Tokens issued before now are turned away. */
  revoke(subjectId: string, nowMs = Date.now()) {
    this.sweep(nowMs);
    // One second back, because a JWT "issued at" is whole seconds and may round down to this second.
    this.cutoff.set(subjectId, Math.floor(nowMs / 1000) - 1);
  }

  /** True when a token with this "issued at" (seconds, as JWTs carry it) is no longer good. */
  isRevoked(subjectId: string, issuedAtSeconds: number | undefined): boolean {
    const at = this.cutoff.get(subjectId);
    if (at === undefined) return false;
    // A token with no "issued at" cannot be placed in time, so it is treated as old.
    return issuedAtSeconds === undefined || issuedAtSeconds <= at;
  }

  private sweep(nowMs: number) {
    if (nowMs - this.lastSweep < 60_000) return;
    this.lastSweep = nowMs;
    const oldest = Math.floor(nowMs / 1000) - this.keepSeconds;
    for (const [id, at] of this.cutoff) if (at < oldest) this.cutoff.delete(id);
  }

  /** Number of people being tracked. Used by the tests. */
  get size() {
    return this.cutoff.size;
  }
}
