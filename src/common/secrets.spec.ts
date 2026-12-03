import { assertSecrets, secretProblems } from './secrets';

const good = 'x'.repeat(40);
const other = 'y'.repeat(40);

describe('secretProblems', () => {
  it('is happy with two long, different secrets', () => {
    expect(secretProblems({ JWT_ACCESS_SECRET: good, JWT_REFRESH_SECRET: other })).toEqual([]);
  });

  it('catches the example values from .env.example', () => {
    const out = secretProblems({ JWT_ACCESS_SECRET: 'change-me', JWT_REFRESH_SECRET: 'change-me-too' });
    expect(out).toHaveLength(2);
    expect(out[0]).toContain('JWT_ACCESS_SECRET is still the example value');
  });

  it('catches a missing secret', () => {
    expect(secretProblems({ JWT_REFRESH_SECRET: other })).toEqual(['JWT_ACCESS_SECRET is not set.']);
  });

  it('catches a short secret', () => {
    expect(secretProblems({ JWT_ACCESS_SECRET: 'abcdefgh', JWT_REFRESH_SECRET: other })[0]).toContain('only 8 characters');
  });

  it('catches the same secret used twice', () => {
    expect(secretProblems({ JWT_ACCESS_SECRET: good, JWT_REFRESH_SECRET: good })).toEqual([
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are the same. Use a different secret for each.',
    ]);
  });

  it('checks the media secret only when it is set', () => {
    expect(secretProblems({ JWT_ACCESS_SECRET: good, JWT_REFRESH_SECRET: other, MEDIA_SIGNING_SECRET: 'short' })[0]).toContain('MEDIA_SIGNING_SECRET');
  });
});

describe('assertSecrets', () => {
  it('throws in production', () => {
    expect(() => assertSecrets({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'change-me', JWT_REFRESH_SECRET: other })).toThrow();
  });

  it('only warns elsewhere', () => {
    const said: string[] = [];
    assertSecrets({ NODE_ENV: 'development', JWT_ACCESS_SECRET: 'change-me', JWT_REFRESH_SECRET: other }, (m) => said.push(m));
    expect(said).toHaveLength(1);
  });

  it('says nothing when the secrets are fine', () => {
    const said: string[] = [];
    assertSecrets({ NODE_ENV: 'production', JWT_ACCESS_SECRET: good, JWT_REFRESH_SECRET: other }, (m) => said.push(m));
    expect(said).toEqual([]);
  });
});
