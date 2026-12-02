import { canRemind, cartValue, idleHours, isAbandoned, normaliseEmail } from './customers.rules';

const now = new Date('2026-12-02T12:00:00Z');
const ago = (h: number) => new Date(now.getTime() - h * 3600_000);

describe('abandoned carts', () => {
  it('needs items, active status and a day of silence', () => {
    expect(isAbandoned({ status: 'ACTIVE', updatedAt: ago(30), itemCount: 2 }, now)).toBe(true);
    expect(isAbandoned({ status: 'ACTIVE', updatedAt: ago(24), itemCount: 1 }, now)).toBe(true);
    expect(isAbandoned({ status: 'ACTIVE', updatedAt: ago(23), itemCount: 1 }, now)).toBe(false);
    expect(isAbandoned({ status: 'CONVERTED', updatedAt: ago(90), itemCount: 1 }, now)).toBe(false);
    expect(isAbandoned({ status: 'ACTIVE', updatedAt: ago(90), itemCount: 0 }, now)).toBe(false);
  });
  it('counts idle hours and cart value', () => {
    expect(idleHours(ago(5.9), now)).toBe(5);
    expect(idleHours(new Date(now.getTime() + 1000), now)).toBe(0);
    expect(cartValue([{ qty: 2, unitPriceMinor: 1500 }, { qty: 1, unitPriceMinor: 990 }])).toBe(3990);
  });
});

describe('reminders', () => {
  it('needs an email', () => { expect(canRemind({ remindersSent: 0 }, now).ok).toBe(false); expect(canRemind({ customerEmail: 'a@b.my', remindersSent: 0 }, now).ok).toBe(true); });
  it('stops after 3 and spaces them a day apart', () => {
    expect(canRemind({ email: 'a@b.my', remindersSent: 3 }, now).ok).toBe(false);
    expect(canRemind({ email: 'a@b.my', remindersSent: 1, lastReminderAt: ago(2) }, now).ok).toBe(false);
    expect(canRemind({ email: 'a@b.my', remindersSent: 1, lastReminderAt: ago(25) }, now).ok).toBe(true);
  });
  it('lowercases emails', () => { expect(normaliseEmail('  Ann@Shop.MY ')).toBe('ann@shop.my'); });
});
