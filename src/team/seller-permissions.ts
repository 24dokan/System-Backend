/**
 * What a seller's team login may do. The store owner can always do everything; every other login only gets what
 * the owner ticked. "Edit" always includes "view" of the same area.
 */
export type SellerPerm = { key: string; group: string; label: string };

export const SELLER_PERMISSIONS: SellerPerm[] = [
  { key: 'products.view', group: 'Products', label: 'See products, pictures and imports' },
  { key: 'products.edit', group: 'Products', label: 'Add and change products, upload pictures, import and export' },
  { key: 'orders.view', group: 'Orders', label: 'See orders, shipments and returns' },
  { key: 'orders.edit', group: 'Orders', label: 'Create orders, update their status, handle returns' },
  { key: 'stock.view', group: 'Stock', label: 'See stock levels and movements' },
  { key: 'stock.edit', group: 'Stock', label: 'Change stock and create shipments to the warehouse' },
  { key: 'promotions.view', group: 'Promotions', label: 'See promotions' },
  { key: 'promotions.edit', group: 'Promotions', label: 'Create and change promotions' },
  { key: 'reports.view', group: 'Reports', label: 'See sales reports' },
  { key: 'earnings.view', group: 'Money', label: 'See earnings, commission and payouts' },
  { key: 'profile.edit', group: 'Store', label: 'Change the store profile, logo and banner' },
];
export const ALL_SELLER_KEYS = SELLER_PERMISSIONS.map((p) => p.key);

export const SELLER_PRESETS: { id: string; label: string; help: string; keys: string[] }[] = [
  { id: 'FULL', label: 'Full access', help: 'Everything the owner can do except managing the team.', keys: ALL_SELLER_KEYS },
  { id: 'OPERATIONS', label: 'Orders and stock', help: 'Packs and ships: orders and stock, and can see products.', keys: ['products.view', 'orders.view', 'orders.edit', 'stock.view', 'stock.edit'] },
  { id: 'CATALOGUE', label: 'Products only', help: 'Adds and edits products and pictures.', keys: ['products.view', 'products.edit', 'promotions.view'] },
  { id: 'VIEW', label: 'View only', help: 'Can look at everything except money, and change nothing.', keys: ['products.view', 'orders.view', 'stock.view', 'promotions.view', 'reports.view'] },
];

/** Keeps only known keys, once each, and adds "view" wherever "edit" is given. */
export function cleanSellerPermissions(input: unknown): string[] {
  const set = new Set<string>();
  for (const k of Array.isArray(input) ? input : []) if (typeof k === 'string' && ALL_SELLER_KEYS.includes(k)) set.add(k);
  for (const k of [...set]) if (k.endsWith('.edit')) { const v = k.replace('.edit', '.view'); if (ALL_SELLER_KEYS.includes(v)) set.add(v); }
  return ALL_SELLER_KEYS.filter((k) => set.has(k));
}

/** Which part of the API belongs to which area. Anything not listed is open to every login of the store. */
const AREAS: [RegExp, string][] = [
  [/^\/api\/(products|options|import-export|seo\/products)(\/|$)/, 'products'],
  [/^\/api\/(orders|returns)(\/|$)/, 'orders'],
  [/^\/api\/stock(\/|$)/, 'stock'],
  [/^\/api\/promotions(\/|$)/, 'promotions'],
];

/** The permission a request needs, or null when any login of the store may do it. */
export function neededSellerPermission(method: string, rawPath: string): string | null {
  const path = rawPath.split('?')[0];
  const read = method === 'GET' || method === 'HEAD';
  for (const [re, area] of AREAS) if (re.test(path)) return `${area}.${read ? 'view' : 'edit'}`;
  if (/^\/api\/reports(\/|$)/.test(path)) return 'reports.view';
  if (/^\/api\/(accounting|commission|settlements)(\/|$)/.test(path)) return 'earnings.view';
  if (/^\/api\/sellers(\/|$)/.test(path) && !read) return 'profile.edit';
  return null;
}

/** "orders.view" is satisfied by "orders.edit" too. */
export function sellerAllows(held: string[], needed: string | null): boolean {
  if (!needed) return true;
  if (held.includes(needed)) return true;
  return needed.endsWith('.view') && held.includes(needed.replace('.view', '.edit'));
}
