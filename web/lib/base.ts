/**
 * Where the website lives on its address: '' normally, '/exporters' when it is served under a path such as
 * https://24dokan.com/exporters. Fixed when the site is built (BASE_PATH, see next.config.mjs).
 *
 * Next.js adds it by itself to <Link>, router.push and its own files. It does NOT add it to plain
 * fetch() calls, plain <a href> links, window.open or window.location, so those go through withBase().
 */
export const BASE_PATH: string = process.env.NEXT_PUBLIC_BASE_PATH || '';

/** "/api/x" becomes "/exporters/api/x" under a base path. Anything that is not a site-relative path is left alone. */
export function withBase(path: string): string {
  return BASE_PATH && path.startsWith('/') && !path.startsWith('//') && !path.startsWith(`${BASE_PATH}/`) && path !== BASE_PATH
    ? BASE_PATH + path
    : path;
}

/** The path of the page as the site sees it, without the base path: "/exporters/seller" gives "/seller". */
export function sitePath(pathname: string): string {
  return BASE_PATH && (pathname === BASE_PATH || pathname.startsWith(`${BASE_PATH}/`)) ? pathname.slice(BASE_PATH.length) || '/' : pathname;
}
