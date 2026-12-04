import { RevokedSessions } from './revoked-sessions';

const SECOND = 1000;

describe('RevokedSessions', () => {
  it('lets a token through when nothing has been revoked', () => {
    const r = new RevokedSessions();
    expect(r.isRevoked('u1', 1000)).toBe(false);
  });

  it('turns away a token issued before the person signed out', () => {
    const r = new RevokedSessions();
    const now = 1_700_000_000 * SECOND;
    r.revoke('u1', now);
    expect(r.isRevoked('u1', 1_700_000_000 - 60)).toBe(true); // issued a minute earlier
    expect(r.isRevoked('u1', 1_700_000_000 - 1)).toBe(true);
  });

  it('lets a token issued after signing out through, so the next sign-in works', () => {
    const r = new RevokedSessions();
    const now = 1_700_000_000 * SECOND;
    r.revoke('u1', now);
    expect(r.isRevoked('u1', 1_700_000_001)).toBe(false);
    // A JWT records whole seconds, so signing straight back in within the same second must still work.
    expect(r.isRevoked('u1', 1_700_000_000)).toBe(false);
  });

  it('only affects the person who signed out', () => {
    const r = new RevokedSessions();
    r.revoke('u1', 1_700_000_000 * SECOND);
    expect(r.isRevoked('u2', 1_699_999_000)).toBe(false);
  });

  it('treats a token with no issued-at as old', () => {
    const r = new RevokedSessions();
    r.revoke('u1', 1_700_000_000 * SECOND);
    expect(r.isRevoked('u1', undefined)).toBe(true);
  });

  it('forgets people whose tokens would have expired anyway', () => {
    const r = new RevokedSessions();
    r.keepSeconds = 60;
    const now = 1_700_000_000 * SECOND;
    r.revoke('u1', now);
    expect(r.size).toBe(1);
    r.revoke('u2', now + 3600 * SECOND); // an hour later, well past the 60 second window
    expect(r.size).toBe(1);
    expect(r.isRevoked('u1', 1_699_999_000)).toBe(false);
  });
});
