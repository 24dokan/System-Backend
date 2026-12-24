import { randomInt } from 'crypto';

const LOWER = 'abcdefghijkmnopqrstuvwxyz', UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ', DIGITS = '23456789', ALL = LOWER + UPPER + DIGITS;

/**
 * A password for a new vendor login, made by the server and shown once to the administrator.
 * 16 characters with no look-alikes (no 0/O, 1/l/I), and always at least one lower case letter, capital and digit.
 */
export function newTemporaryPassword(): string {
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), ...Array.from({ length: 13 }, () => pick(ALL))];
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}
