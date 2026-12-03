import { actionName, scrubBody, shouldAudit } from './audit.rules';

describe('shouldAudit', () => {
  it('keeps the requests that change something', () => {
    expect(shouldAudit('POST', '/api/orders')).toBe(true);
    expect(shouldAudit('PUT', '/api/products/abc')).toBe(true);
    expect(shouldAudit('patch', '/api/sellers/abc')).toBe(true);
    expect(shouldAudit('DELETE', '/api/banners/abc')).toBe(true);
  });

  it('ignores reads', () => {
    expect(shouldAudit('GET', '/api/orders')).toBe(false);
    expect(shouldAudit('HEAD', '/api/orders')).toBe(false);
    expect(shouldAudit('OPTIONS', '/api/orders')).toBe(false);
  });

  it('ignores the noisy routes', () => {
    expect(shouldAudit('POST', '/api/auth/refresh')).toBe(false);
    expect(shouldAudit('POST', '/api/store/auth/refresh')).toBe(false);
    expect(shouldAudit('PUT', '/api/store/cart/items')).toBe(false);
  });
});

describe('scrubBody', () => {
  it('takes out passwords, tokens and codes', () => {
    expect(scrubBody({ email: 'a@b.com', password: 'hunter2' })).toEqual({ email: 'a@b.com', password: '[removed]' });
    expect(scrubBody({ current: 'old', newPassword: 'new' })).toEqual({ current: '[removed]', newPassword: '[removed]' });
    expect(scrubBody({ refreshToken: 'ey...' })).toEqual({ refreshToken: '[removed]' });
    expect(scrubBody({ code: '123456' })).toEqual({ code: '[removed]' });
    expect(scrubBody({ bankAccountNumber: '1234' })).toEqual({ bankAccountNumber: '[removed]' });
  });

  it('takes them out whatever the capitals', () => {
    expect(scrubBody({ Password: 'x', PASSWORD: 'y' })).toEqual({ Password: '[removed]', PASSWORD: '[removed]' });
  });

  it('takes them out inside nested objects and arrays', () => {
    expect(scrubBody({ users: [{ email: 'a@b.com', password: 'x' }] })).toEqual({ users: [{ email: 'a@b.com', password: '[removed]' }] });
  });

  it('keeps everything else', () => {
    expect(scrubBody({ qty: 2, name: 'Tee', live: true, note: null })).toEqual({ qty: 2, name: 'Tee', live: true, note: null });
  });

  it('shortens a very long string', () => {
    const out = scrubBody({ note: 'a'.repeat(900) }) as { note: string };
    expect(out.note).toHaveLength(503);
  });

  it('stops going deeper after a few levels', () => {
    expect(scrubBody({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({ a: { b: { c: { d: '[too deep]' } } } });
  });
});

describe('actionName', () => {
  it('reads as method and path, without the query', () => {
    expect(actionName('post', '/api/orders?x=1')).toBe('POST /api/orders');
  });
});
