/**
 * Password rules for every kind of login: staff, sellers and shoppers.
 * Length is the main thing that matters, so the list below only blocks the passwords that get guessed first.
 */
export const MIN_PASSWORD_LENGTH = 10;

/** Passwords that appear at the top of every leaked-password list. Compared without case or spacing. */
const TOO_COMMON_RAW = [
  'password', 'password1', 'password123', 'passw0rd', 'p@ssword', 'p@ssw0rd', 'letmein', 'welcome', 'welcome1',
  'qwerty', 'qwerty123', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1q2w3e4r', '1qaz2wsx', 'q1w2e3r4', 'abc123',
  '123456', '1234567', '12345678', '123456789', '1234567890', '111111', '000000', '121212', 'iloveyou',
  'admin', 'admin123', 'administrator', 'root', 'rootroot', 'changeme', 'change-me', 'change-me-now', 'secret',
  'football', 'baseball', 'dragon', 'monkey', 'sunshine', 'princess', 'superman', 'trustno1', 'starwars',
  'turkiye', 'turkey', 'istanbul', 'ankara', 'izmir', 'galatasaray', 'fenerbahce', 'besiktas', 'trabzonspor',
  'sifre', 'parola', 'merhaba', 'seninle', 'askim', 'canim',
  'company', 'company123', 'default', 'temporary', 'temp1234', 'test1234', 'testtest', 'demo1234',
];

const normalise = (s: string) => s.toLowerCase().replace(/[\s_\-.]/g, '');
/** Compared in the same tidied-up form as what the person types, so "Change Me Now" is caught too. */
const TOO_COMMON = new Set(TOO_COMMON_RAW.map(normalise));

/** Returns a message to show the person, or null when the password is acceptable. */
export function passwordProblem(password: string, email?: string): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > 200) return 'That password is too long.';
  const plain = normalise(password);
  if (TOO_COMMON.has(plain)) return 'That password is one of the most commonly guessed. Please pick another.';
  if (/^(.)\1+$/.test(password)) return 'Please use more than one repeated character.';
  if (isRun(password)) return 'Please avoid a straight run of characters such as 1234567890 or abcdefghij.';
  if (email) {
    const local = normalise(email.split('@')[0] ?? '');
    if (local.length >= 3 && (plain.includes(local) || local.includes(plain))) {
      return 'Please do not use your email address as your password.';
    }
  }
  return null;
}

/** True for 1234567890, abcdefghij and the same backwards. */
function isRun(password: string): boolean {
  if (password.length < MIN_PASSWORD_LENGTH) return false;
  const step = (a: string, b: string) => b.charCodeAt(0) - a.charCodeAt(0);
  const first = step(password[0], password[1]);
  if (first !== 1 && first !== -1) return false;
  for (let i = 1; i < password.length - 1; i++) if (step(password[i], password[i + 1]) !== first) return false;
  return true;
}
