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
  it('says how many tries are left', () => {
    const l = new AttemptLimiter(3, 1000);
    expect(l.remaining('a', 3, 0)).toBe(3);
    l.hit('a', 0);
    l.hit('a', 1);
    expect(l.remaining('a', 3, 2)).toBe(1);
    expect(l.remaining('a', 3, 1001)).toBe(3);
  });
  it('takes the allowance at the call, so one limiter can serve several limits', () => {
    const l = new AttemptLimiter(100, 1000);
    expect([l.allowed('a', 2, 0), l.allowed('a', 2, 1), l.allowed('a', 2, 2)]).toEqual([true, true, false]);
  });
  it('forgets keys whose window has passed, so memory does not grow for ever', () => {
    const l = new AttemptLimiter(1, 1000);
    for (let i = 0; i < 500; i++) l.hit(`k${i}`, 0);
    expect(l.size).toBe(500);
    l.hit('later', 5000); // any call sweeps what has expired
    expect(l.size).toBe(1);
  });
});
