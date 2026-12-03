import { passwordProblem } from './password.rules';

describe('passwordProblem', () => {
  it('accepts a reasonable password', () => {
    expect(passwordProblem('rambutan-sunset-41')).toBeNull();
    expect(passwordProblem('Teh Tarik Pagi 9')).toBeNull();
  });

  it('needs at least ten characters', () => {
    expect(passwordProblem('short1')).toBe('Use at least 10 characters.');
    expect(passwordProblem('123456789')).toBe('Use at least 10 characters.');
  });

  it('turns away the passwords that get guessed first', () => {
    expect(passwordProblem('password123')).toContain('commonly guessed');
    expect(passwordProblem('change-me-now')).toContain('commonly guessed');
    expect(passwordProblem('CHANGE ME NOW')).toContain('commonly guessed');
    expect(passwordProblem('1234567890')).toContain('commonly guessed');
    expect(passwordProblem('defghijklm')).toContain('straight run');
    expect(passwordProblem('aaaaaaaaaa')).toContain('repeated character');
    expect(passwordProblem('abcdefghij')).toContain('straight run');
  });

  it('turns away the person’s own email address', () => {
    expect(passwordProblem('rambutan-sunset-41', 'nurul.aziz@example.com')).toBeNull();
    expect(passwordProblem('nurul.aziz.1', 'nurul.aziz@example.com')).toContain('email address');
    expect(passwordProblem('nurulaziz01', 'nurul.aziz@example.com')).toContain('email address');
    expect(passwordProblem('NurulAziz!!', 'nurulaziz@example.com')).toContain('email address');
  });

  it('allows a long password that merely contains common words', () => {
    expect(passwordProblem('my password is a secret')).toBeNull();
  });

  it('rejects a password that is far too long to hash', () => {
    expect(passwordProblem('a1'.repeat(200))).toBe('That password is too long.');
  });
});
