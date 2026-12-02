import { canMoveReferral, makeCode, referralAmount, totalsByStatus } from './affiliates.rules';

describe('affiliate commission', () => {
  it('is a rounded percent of the items value', () => {
    expect(referralAmount(10000, 5)).toBe(500);
    expect(referralAmount(9999, 7.5)).toBe(750); // 749.925 rounds to 750
    expect(referralAmount(0, 10)).toBe(0);
  });
  it('moves forward only', () => {
    expect(canMoveReferral('PENDING', 'APPROVED')).toBe(true);
    expect(canMoveReferral('APPROVED', 'PAID')).toBe(true);
    expect(canMoveReferral('PENDING', 'PAID')).toBe(false);
    expect(canMoveReferral('PAID', 'REJECTED')).toBe(false);
  });
  it('makes tidy codes', () => {
    expect(makeCode('Amira Hassan', () => 0.4821)).toBe('AMIRAHAS4821');
    expect(makeCode('!!!', () => 0.0007)).toBe('AFF0007');
  });
  it('totals by status', () => {
    expect(totalsByStatus([{ status: 'PENDING', amountMinor: 100 }, { status: 'PAID', amountMinor: 250 }, { status: 'PENDING', amountMinor: 50 }, { status: 'REJECTED', amountMinor: 999 }]))
      .toEqual({ pendingMinor: 150, approvedMinor: 0, paidMinor: 250 });
  });
});
