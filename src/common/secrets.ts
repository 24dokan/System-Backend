/**
 * Checks the secrets in the environment before the app starts serving.
 * A guessable JWT secret lets anyone mint an administrator token, so in production this stops the app instead of warning.
 */
const PLACEHOLDERS = new Set([
  'change-me', 'change-me-too', 'change-me-now', 'changeme', 'secret', 'mysecret', 'jwtsecret', 'topsecret',
  'password', 'test', 'dev', 'development', 'example', 'placeholder', 'todo', 'xxx', 'abc123', '123456',
]);

const MIN_SECRET_LENGTH = 32;

export interface SecretEnv {
  JWT_ACCESS_SECRET?: string;
  JWT_REFRESH_SECRET?: string;
  MEDIA_SIGNING_SECRET?: string;
  SEED_ADMIN_PASSWORD?: string;
}

/** Returns one message per problem found. An empty list means the secrets are usable. */
export function secretProblems(env: SecretEnv): string[] {
  const out: string[] = [];
  const check = (name: keyof SecretEnv, required: boolean) => {
    const value = env[name];
    if (!value) {
      if (required) out.push(`${name} is not set.`);
      return;
    }
    if (PLACEHOLDERS.has(value.trim().toLowerCase())) out.push(`${name} is still the example value. Replace it with a random secret.`);
    else if (value.length < MIN_SECRET_LENGTH) out.push(`${name} is only ${value.length} characters. Use at least ${MIN_SECRET_LENGTH}.`);
  };
  check('JWT_ACCESS_SECRET', true);
  check('JWT_REFRESH_SECRET', true);
  check('MEDIA_SIGNING_SECRET', false);
  if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    out.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are the same. Use a different secret for each.');
  }
  if (env.SEED_ADMIN_PASSWORD && PLACEHOLDERS.has(env.SEED_ADMIN_PASSWORD.trim().toLowerCase())) {
    out.push('SEED_ADMIN_PASSWORD is still the example value. Replace it before seeding.');
  }
  return out;
}

/** Prints the problems. In production it throws, so a misconfigured server does not start. */
export function assertSecrets(env: SecretEnv & { NODE_ENV?: string }, log: (m: string) => void = console.warn) {
  const problems = secretProblems(env);
  if (!problems.length) return;
  const heading = 'Problems with the secrets in .env:';
  if (env.NODE_ENV === 'production') throw new Error([heading, ...problems.map((p) => `  - ${p}`)].join('\n'));
  log([heading, ...problems.map((p) => `  - ${p}`), '  The app will start because this is not production, but fix these before going live.'].join('\n'));
}

/** A long random secret, for the message that tells someone how to make one. */
export const SECRET_HINT = 'Make one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"';
