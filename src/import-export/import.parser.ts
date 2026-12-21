import { slugify } from '../common/slugify';

export const OPTION_SLOTS = 5;
export const MAX_ROWS = 2000;
export const MAX_SKUS_PER_PRODUCT = 500;

export const COLUMNS = [
  'product_key', 'name', 'description', 'category',
  ...Array.from({ length: OPTION_SLOTS }, (_, i) => [`option${i + 1}_name`, `option${i + 1}_value`]).flat(),
  'sku_code', 'price', 'currency', 'images', 'stock_location',
];
export const REQUIRED_COLUMNS = ['product_key', 'name', 'category', 'price'];

export interface ParsedProduct {
  key: string;
  name: string;
  description?: string;
  categoryId: string;
  options: { name: string; values: string[] }[];
  /** Each price is in the currency written on its row (or the file's default). Converted to the base currency when saved. */
  skus: { code?: string; priceMinor: number; currency: string; values: string[] }[];
  /** File names of the pictures that belong to this product, in order. The first is the cover. */
  images: string[];
  /** Where the stock is kept. Empty in the file means the 24Dokan warehouse. */
  stockLocation: 'PLATFORM' | 'OWN' | 'BOTH';
  /** True when the file says where the stock is kept, so an update changes it only then. */
  stockLocationSet?: boolean;
  rows: number[];
}
export interface ParseOptions {
  /** Used for rows whose currency cell is empty. */
  defaultCurrency: string;
  /** Codes that can be used right now (switched on and with a rate). Omit to accept any three-letter code. */
  currencies?: Set<string>;
}
/** Reads the stock_location cell: 24dokan (or empty), own, or both. Returns null for anything else. */
export function parseStockLocation(raw: string | undefined): 'PLATFORM' | 'OWN' | 'BOTH' | null {
  const t = (raw ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!t || t === '24dokan' || t === 'platform' || t === 'warehouse') return 'PLATFORM';
  if (t === 'own' || t === 'seller' || t === 'mine') return 'OWN';
  if (t === 'both') return 'BOTH';
  return null;
}
export const MAX_IMAGES_PER_PRODUCT = 10;
export const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
export interface RejectedGroup { key: string | null; rows: number[]; errors: string[] }

/**
 * Reads an amount the way people write it, and returns it in hundredths: "59.90" and "59,90" both give 5990.
 * Turkish files write "1.299,90" and English ones "1,299.90"; when both marks appear the last one is the decimal point.
 * A single mark followed by exactly three digits ("1.299") could be either, so it is refused instead of guessed.
 * Returns null for anything else, including negative numbers and more than 2 decimals.
 */
export function parsePrice(raw: string): number | null {
  const t = raw.replace(/[\s\u00a0]/g, '');
  if (!/^[\d.,]+$/.test(t)) return null;
  const lastDot = t.lastIndexOf('.'), lastComma = t.lastIndexOf(',');
  let whole: string, cents = '';
  if (lastDot >= 0 && lastComma >= 0) {
    const at = Math.max(lastDot, lastComma);
    whole = t.slice(0, at); cents = t.slice(at + 1);
    // Everything before the decimal mark must be digits grouped in threes with the other mark.
    if (!/^\d{1,3}([.,]\d{3})*$/.test(whole) || new Set(whole.match(/[.,]/g)).size > 1 || whole.includes(t[at])) return null;
    whole = whole.replace(/[.,]/g, '');
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = t.split(mark);
    if (parts.length > 2) {
      // "1.299.000": the mark can only be a thousands separator.
      if (!parts.slice(1).every((x) => x.length === 3) || !/^\d{1,3}$/.test(parts[0])) return null;
      whole = parts.join('');
    } else {
      [whole, cents] = parts;
      if (cents.length === 3) return null; // "1.299": thousands or decimals, we cannot tell
    }
  } else {
    whole = t;
  }
  if (!/^\d{1,9}$/.test(whole) || (cents && !/^\d{1,2}$/.test(cents))) return null;
  return Number(whole) * 100 + Number(cents.padEnd(2, '0') || 0);
}

/** Splits an "images" cell such as "front.jpg | back.jpg" into trimmed names, without repeats. */
export function splitImages(cell: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of cell.split('|')) {
    const name = raw.trim().split(/[\\/]/).pop()!.trim();
    if (name && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); out.push(name); }
  }
  return out;
}

export type CategoryResolver = (input: string) => { id: string } | { error: string };

/** Matches "Parent > Child" paths, a unique leaf name, or an id. Case-insensitive. */
export function makeCategoryResolver(cats: { id: string; name: string; parentId: string | null }[]): CategoryResolver {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const pathOf = (id: string): string => {
    const c = byId.get(id)!;
    return c.parentId && byId.has(c.parentId) ? `${pathOf(c.parentId)} > ${c.name}` : c.name;
  };
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s*>\s*/g, ' > ');
  const paths = new Map<string, string>();
  const leaves = new Map<string, string[]>();
  for (const c of cats) {
    paths.set(norm(pathOf(c.id)), c.id);
    const k = norm(c.name);
    leaves.set(k, [...(leaves.get(k) ?? []), c.id]);
  }
  return (input) => {
    const k = norm(input);
    if (byId.has(input.trim())) return { id: input.trim() };
    const p = paths.get(k);
    if (p) return { id: p };
    const l = leaves.get(k);
    if (l?.length === 1) return { id: l[0] };
    if (l && l.length > 1) return { error: `Category "${input}" is ambiguous. Use the full path, e.g. "Parent > Child"` };
    return { error: `Category "${input}" not found` };
  };
}

const CODE_RE = /^[A-Za-z0-9._-]{2,80}$/;

/** Groups rows (one per SKU) by product_key and validates each group. Row numbers are CSV line numbers (header = 1). */
export function buildProducts(rows: Record<string, string>[], resolve: CategoryResolver, opts: ParseOptions = { defaultCurrency: 'MYR' }) {
  const valid: ParsedProduct[] = [];
  const rejected: RejectedGroup[] = [];
  const groups = new Map<string, { row: number; r: Record<string, string> }[]>();

  rows.forEach((raw, i) => {
    const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, (v ?? '').trim()]));
    const row = i + 2;
    if (!r.product_key) {
      rejected.push({ key: null, rows: [row], errors: ['product_key is empty'] });
      return;
    }
    groups.set(r.product_key, [...(groups.get(r.product_key) ?? []), { row, r }]);
  });

  for (const [key, items] of groups) {
    const errors: string[] = [];
    const err = (row: number, msg: string) => errors.push(`Row ${row}: ${msg}`);
    const first = items[0];
    const lineNos = items.map((x) => x.row);

    const name = first.r.name;
    if (name.length < 2 || name.length > 200) err(first.row, 'name must be 2 to 200 characters');
    const cat = first.r.category ? resolve(first.r.category) : { error: 'category is empty' };
    if ('error' in cat) err(first.row, cat.error);
    if (items.length > MAX_SKUS_PER_PRODUCT) errors.push(`More than ${MAX_SKUS_PER_PRODUCT} variations for one product`);

    // Option names come from the first row. Every row must give a value for each of them.
    const optionNames: { slot: number; name: string }[] = [];
    for (let s = 1; s <= OPTION_SLOTS; s++) {
      const n = first.r[`option${s}_name`];
      if (n) optionNames.push({ slot: s, name: n });
    }
    if (new Set(optionNames.map((o) => o.name.toLowerCase())).size !== optionNames.length) {
      err(first.row, 'option names must be unique');
    }

    const seenCombos = new Set<string>();
    const skus: ParsedProduct['skus'] = [];
    for (const { row, r } of items) {
      if (row !== first.row) {
        if (r.name && r.name !== name) err(row, 'name differs from the first row of this product');
        if (r.category && r.category !== first.r.category) err(row, 'category differs from the first row of this product');
      }
      for (let s = 1; s <= OPTION_SLOTS; s++) {
        const declared = optionNames.find((o) => o.slot === s);
        if (!declared && (r[`option${s}_value`] || (row !== first.row && r[`option${s}_name`]))) {
          err(row, `option${s} is not declared on the first row of this product`);
        }
        if (declared && r[`option${s}_name`] && r[`option${s}_name`].toLowerCase() !== declared.name.toLowerCase()) {
          err(row, `option${s}_name differs from the first row`);
        }
      }
      const values = optionNames.map((o) => r[`option${o.slot}_value`]);
      if (values.some((v) => !v)) {
        // Nothing to compare against the other rows, so the duplicate check is skipped for this one.
        err(row, 'every option needs a value');
      } else {
        const ck = values.map((v) => v.toLowerCase()).join('|');
        if (seenCombos.has(ck)) err(row, 'duplicate variation (same option values)');
        seenCombos.add(ck);
      }

      const priceMinor = parsePrice(r.price);
      if (priceMinor === null || priceMinor <= 0) err(row, 'price must be just the number, above zero, with at most 2 decimals, e.g. 59.90 or 59,90 (write 1299, not 1.299)');
      const currency = (r.currency || opts.defaultCurrency).toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) err(row, `currency "${r.currency}" is not a three-letter code such as TRY or MYR`);
      else if (opts.currencies && !opts.currencies.has(currency)) err(row, `${currency} is not switched on, or has no exchange rate yet. Use one of: ${[...opts.currencies].sort().join(', ')}`);
      if (r.sku_code && !CODE_RE.test(r.sku_code)) err(row, 'sku_code may only use letters, digits, dot, dash, underscore (2 to 80 characters)');
      skus.push({ code: r.sku_code ? r.sku_code.toUpperCase() : undefined, priceMinor: priceMinor ?? 0, currency, values });
    }
    // Pictures are listed on any row of the product; together they make one ordered list.
    const images = items.flatMap((x) => splitImages(x.r.images ?? '')).filter((n, i, all) => all.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i);
    const badImage = images.find((n) => !IMAGE_EXT.test(n));
    if (badImage) err(first.row, `"${badImage}" is not a picture file (use .jpg, .png, .webp or .gif)`);
    if (images.length > MAX_IMAGES_PER_PRODUCT) err(first.row, `At most ${MAX_IMAGES_PER_PRODUCT} pictures per product`);
    const stockLocation = parseStockLocation(items.map((x) => x.r.stock_location).find((v) => v));
    if (!stockLocation) err(first.row, 'stock_location must be 24dokan, own or both (or empty for 24dokan)');
    // Without options there can only be one variation.
    if (!optionNames.length && items.length > 1) errors.push('A product without options can only have one row');

    if (errors.length || 'error' in cat) {
      rejected.push({ key, rows: lineNos, errors });
      continue;
    }
    valid.push({
      key, name, description: first.r.description || undefined, categoryId: cat.id,
      options: optionNames.map((o, idx) => ({
        name: o.name,
        values: [...new Map(skus.map((s) => [s.values[idx].toLowerCase(), s.values[idx]])).values()],
      })),
      skus, images, stockLocation: stockLocation ?? 'PLATFORM', stockLocationSet: items.some((x) => !!x.r.stock_location), rows: lineNos,
    });
  }

  // The same explicit sku_code in two products: reject the later product.
  const owner = new Map<string, string>();
  const finalValid: ParsedProduct[] = [];
  for (const p of valid) {
    const dup = p.skus.find((s) => s.code && owner.has(s.code) && owner.get(s.code) !== p.key);
    if (dup) {
      rejected.push({ key: p.key, rows: p.rows, errors: [`sku_code ${dup.code} is already used by product "${owner.get(dup.code!)}" in this file`] });
      continue;
    }
    p.skus.forEach((s) => s.code && owner.set(s.code, p.key));
    finalValid.push(p);
  }
  return { valid: finalValid, rejected };
}

/** Suggested code for a SKU that has none. */
export function suggestCode(product: string, values: string[]): string {
  return [slugify(product).slice(0, 30), ...values.map((v) => slugify(v))].join('-').toUpperCase();
}
