/**
 * Sorting for list screens. The browser sends ?sort=field:asc or ?sort=field:desc, and each list names the
 * fields it allows. Anything else is ignored, so nobody can ask the database to sort by a column we did not offer.
 */
export type SortDir = 'asc' | 'desc';

export const SORT_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,30}:(asc|desc)$/;

/** Splits "total:desc" into its parts, or null when it is missing or malformed. */
export function readSort(sort: string | undefined): { field: string; dir: SortDir } | null {
  if (!sort || !SORT_PATTERN.test(sort)) return null;
  const [field, dir] = sort.split(':');
  return { field, dir: dir as SortDir };
}

/**
 * Builds a Prisma `orderBy` list. `allowed` maps a field name to a function that makes the ordering for one direction,
 * for example `{ total: (d) => ({ totalMinor: d }) }`. `fallback` is used when nothing valid was asked for,
 * and is always added last so rows with equal values keep a steady order from page to page.
 */
export function orderFor(sort: string | undefined, allowed: Record<string, (dir: SortDir) => Record<string, any>>, fallback: Array<Record<string, any>>): any[] {
  const s = readSort(sort);
  const make = s && Object.prototype.hasOwnProperty.call(allowed, s.field) ? allowed[s.field] : null;
  return make ? [make(s!.dir), ...fallback] : fallback;
}

/** Sorts rows already in memory (for lists built from several queries). Numbers compare as numbers, text without case. */
export function sortRows<R>(rows: R[], sort: string | undefined, allowed: Record<string, (row: R) => number | string | null>): R[] {
  const s = readSort(sort);
  const get = s && Object.prototype.hasOwnProperty.call(allowed, s.field) ? allowed[s.field] : null;
  if (!s || !get) return rows;
  const sign = s.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: 'base' })) * sign;
  });
}
