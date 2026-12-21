import { createHash, randomBytes } from 'crypto';

/** A link that proves someone can read an inbox. Only the hash is stored, so a copy of the database cannot be used to verify anyone. */
export function newToken() { return randomBytes(32).toString('base64url'); }
export function hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }

export const VERIFY_HOURS = 48;
/** At most this many verification emails to one address in an hour, so the form cannot be used to flood an inbox. */
export const VERIFY_PER_HOUR = 3;

export type Mail = { to: string; subject: string; text: string; html: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** The wording of the verification email. The link is only ever one we built, never text from a form. */
export function verifyEmailMail(to: string, name: string | null | undefined, link: string): Mail {
  const hi = name?.trim() ? `Hello ${name.trim()},` : 'Hello,';
  const text = `${hi}\n\nPlease confirm your email address for 24Dokan by opening this link:\n${link}\n\nThe link works for ${VERIFY_HOURS} hours. If you did not create an account, you can ignore this email.\n\n24Dokan`;
  const html = `<p>${esc(hi)}</p><p>Please confirm your email address for 24Dokan.</p><p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none">Confirm my email</a></p><p style="color:#475569;font-size:13px">Or copy this link into your browser:<br>${esc(link)}</p><p style="color:#475569;font-size:13px">The link works for ${VERIFY_HOURS} hours. If you did not create an account, you can ignore this email.</p><p>24Dokan</p>`;
  return { to, subject: 'Confirm your email for 24Dokan', text, html };
}

export const PASSWORD_MINUTES = 60;
/** At most this many password-change emails to one address in an hour. */
export const PASSWORD_PER_HOUR = 5;

export function confirmPasswordMail(to: string, name: string | null | undefined, link: string): Mail {
  const hi = name?.trim() ? `Hello ${name.trim()},` : 'Hello,';
  const text = `${hi}\n\nSomeone asked to change the password of your 24Dokan account. To confirm it was you, open this link:\n${link}\n\nThe link works for ${PASSWORD_MINUTES} minutes. Until you open it, your old password stays in place. If this was not you, ignore this email and consider changing your password.\n\n24Dokan`;
  const html = `<p>${esc(hi)}</p><p>Someone asked to change the password of your 24Dokan account. To confirm it was you:</p><p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none">Confirm the new password</a></p><p style="color:#475569;font-size:13px">Or copy this link into your browser:<br>${esc(link)}</p><p style="color:#475569;font-size:13px">The link works for ${PASSWORD_MINUTES} minutes. Until you open it, your old password stays in place. If this was not you, ignore this email and consider changing your password.</p><p>24Dokan</p>`;
  return { to, subject: 'Confirm your new 24Dokan password', text, html };
}

export function passwordChangedMail(to: string, name: string | null | undefined): Mail {
  const hi = name?.trim() ? `Hello ${name.trim()},` : 'Hello,';
  const text = `${hi}\n\nThe password of your 24Dokan account was just changed, and you were signed out on your other devices. If this was not you, contact us straight away.\n\n24Dokan`;
  return { to, subject: 'Your 24Dokan password was changed', text, html: `<p>${esc(hi)}</p><p>The password of your 24Dokan account was just changed, and you were signed out on your other devices. If this was not you, contact us straight away.</p><p>24Dokan</p>` };
}

/** Subjects and addresses go into mail headers, where a line break would let someone add headers of their own. */
export function cleanHeader(v: string) { return v.replace(/[\r\n]+/g, ' ').trim(); }
export function isMailAddress(v: string) { return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(v) && v.length <= 254; }

/** Mail text goes out 7-bit safe: UTF-8 headers as encoded words, bodies as base64 in 76-character lines. */
function b64lines(s: string) { return (Buffer.from(s, 'utf8').toString('base64').match(/.{1,76}/g) ?? ['']).join('\r\n'); }
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);

export function buildMime(from: string, mail: Mail, id: string, date = new Date()): string {
  const boundary = `b_${randomBytes(12).toString('hex')}`;
  const domain = from.split('@').pop()?.replace(/[^a-z0-9.-]/gi, '') || 'localhost';
  return [
    `From: ${cleanHeader(from)}`,
    `To: ${cleanHeader(mail.to)}`,
    `Subject: ${word(cleanHeader(mail.subject))}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64lines(mail.text),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64lines(mail.html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

/** The bare address inside "Name <a@b.c>". */
export function bareAddress(v: string) { const m = v.match(/<([^>]+)>/); return (m ? m[1] : v).trim(); }
