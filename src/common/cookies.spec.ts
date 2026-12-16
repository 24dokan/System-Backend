import { basePath, clearRefreshCookie, refreshCookie } from './cookies';

describe('basePath', () => {
  it('is empty when nothing is set', () => {
    expect(basePath('')).toBe('');
    expect(basePath(undefined as any)).toBe('');
    expect(basePath('/')).toBe('');
  });
  it('always starts with one slash and never ends with one', () => {
    expect(basePath('/exporters')).toBe('/exporters');
    expect(basePath('exporters')).toBe('/exporters');
    expect(basePath('/exporters/')).toBe('/exporters');
    expect(basePath(' //a/b// ')).toBe('/a/b');
  });
});

describe('refresh cookie path', () => {
  it('is /api on its own address', () => {
    expect(refreshCookie('sb_refresh', 'x', { basePath: '' })).toContain('Path=/api;');
    expect(clearRefreshCookie('sb_refresh', { basePath: '' })).toContain('Path=/api;');
  });
  it('sits under the base path when the site is served under one', () => {
    expect(refreshCookie('sb_refresh', 'x', { basePath: '/exporters' })).toContain('Path=/exporters/api;');
    // The clearing line must use the same path, or the browser keeps the old cookie.
    expect(clearRefreshCookie('sb_refresh', { basePath: '/exporters' })).toContain('Path=/exporters/api;');
  });
  it('keeps the other protections', () => {
    const c = refreshCookie('sb_refresh', 'x', { basePath: '/exporters', secure: true });
    expect(c).toContain('HttpOnly');
    expect(c).toContain('SameSite=Strict');
    expect(c).toContain('Secure');
  });
});
