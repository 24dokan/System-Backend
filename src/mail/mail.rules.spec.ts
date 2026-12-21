import { buildMime, cleanHeader, confirmPasswordMail, hashToken, isMailAddress, newToken, passwordChangedMail, verifyEmailMail } from './mail.rules';

describe('mail rules', () => {
  it('makes long unique tokens and stores only a hash', () => {
    const a = newToken(), b = newToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(a)).toHaveLength(64);
    expect(hashToken(a)).not.toContain(a);
    expect(hashToken(a)).toBe(hashToken(a));
  });
  it('keeps line breaks out of headers', () => {
    expect(cleanHeader('Hi\r\nBcc: x@y.z')).toBe('Hi Bcc: x@y.z');
  });
  it('checks addresses without letting through list or header tricks', () => {
    expect(isMailAddress('a@b.co')).toBe(true);
    expect(isMailAddress('a@b.co, c@d.co')).toBe(false);
    expect(isMailAddress('a b@c.co')).toBe(false);
    expect(isMailAddress('<a@b.co>')).toBe(false);
  });
  it('escapes names in the html and keeps the link', () => {
    const m = verifyEmailMail('a@b.co', '<b>Ann</b>', 'https://x.test/v?t=1&u=2');
    expect(m.html).not.toContain('<b>Ann</b>');
    expect(m.html).toContain('&lt;b&gt;Ann&lt;/b&gt;');
    expect(m.html).toContain('https://x.test/v?t=1&amp;u=2');
    expect(m.text).toContain('https://x.test/v?t=1&u=2');
  });
  it('builds a message with encoded subject and both bodies', () => {
    const raw = buildMime('24Dokan <no-reply@24dokan.com>', { to: 'a@b.co', subject: 'Café', text: 'hello', html: '<p>hello</p>' }, 'id1', new Date('2026-01-02T03:04:05Z'));
    expect(raw).toContain('Subject: =?UTF-8?B?');
    expect(raw).toContain('Message-ID: <id1@24dokan.com>');
    expect(raw).toContain('Content-Type: multipart/alternative');
    expect(raw).toContain(Buffer.from('hello').toString('base64'));
    expect(raw.split('\r\n').every((l) => l.length <= 998)).toBe(true);
  });
  it('writes the password emails: the link only in the confirmation, never the password', () => {
    const c = confirmPasswordMail('a@b.co', 'Ann', 'https://x.test/confirm-password?token=abc');
    expect(c.text).toContain('https://x.test/confirm-password?token=abc');
    expect(c.text).toContain('old password stays in place');
    const d = passwordChangedMail('a@b.co', '<i>Ann</i>');
    expect(d.html).not.toContain('<i>Ann</i>');
    expect(d.text).not.toContain('http');
  });
});
