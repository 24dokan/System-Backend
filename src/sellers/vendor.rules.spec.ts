import { newTemporaryPassword } from './vendor.rules';

describe('newTemporaryPassword', () => {
  it('is long, mixed and has no look-alike characters', () => {
    for (let i = 0; i < 50; i++) {
      const p = newTemporaryPassword();
      expect(p).toHaveLength(16);
      expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/[2-9]/);
      expect(/[01OlI]/.test(p)).toBe(false);
    }
  });
  it('is different every time', () => {
    expect(new Set(Array.from({ length: 30 }, newTemporaryPassword)).size).toBe(30);
  });
});
