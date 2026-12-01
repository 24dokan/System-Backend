import { daysBetween, toPackSeverity, waited } from './discrepancies.rules';

describe('toPackSeverity', () => {
  it('is fine for a fresh order', () => { expect(toPackSeverity(0)).toBe(null); expect(toPackSeverity(1)).toBe(null); });
  it('is medium from 2 days', () => { expect(toPackSeverity(2)).toBe('medium'); expect(toPackSeverity(3)).toBe('medium'); });
  it('is high from 4 days', () => expect(toPackSeverity(4)).toBe('high'));
});
describe('daysBetween and waited', () => {
  it('counts whole days', () => expect(daysBetween(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-04T23:00:00Z'))).toBe(3));
  it('words', () => { expect(waited(0)).toBe('today'); expect(waited(1)).toBe('1 day'); expect(waited(5)).toBe('5 days'); });
});
