import { AttemptLimiter } from './attempt-limiter';

describe('AttemptLimiter', () => {
  it('allows the set number of tries then blocks', () => {
    const l = new AttemptLimiter(3, 1000);
    expect([l.hit('a', 0), l.hit('a', 1), l.hit('a', 2), l.hit('a', 3)]).toEqual([true, true, true, false]);
  });
  it('lets tries through again after the window', () => {
    const l = new AttemptLimiter(1, 1000);
    expect(l.hit('a', 0)).toBe(true);
    expect(l.hit('a', 999)).toBe(false);
    expect(l.hit('a', 1000)).toBe(true);
  });
  it('counts keys separately and can be reset', () => {
    const l = new AttemptLimiter(1, 1000);
    l.hit('a', 0);
    expect(l.hit('b', 0)).toBe(true);
    l.reset('a');
    expect(l.hit('a', 1)).toBe(true);
  });
});
