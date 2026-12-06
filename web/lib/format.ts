/**
 * Every amount in the system is kept in ringgit (sen). A currency is only a way of looking at those
 * amounts: picking one converts what is shown at today's rate and changes nothing that is stored.
 * The choice is remembered in this browser, with the rates beside it so prices are right on first paint.
 */
export const BASE_CURRENCY = 'MYR';
const PICK_KEY = 'sb_currency';
const RATES_KEY = 'sb_rates';
export type Rate = { code: string; name?: string; symbol?: string; decimals: number; rateToBase: number };

let picked = BASE_CURRENCY;
let rates: Record<string, Rate> = {};
let read = false;

function load() {
  if (read || typeof window === 'undefined') return;
  read = true;
  try {
    rates = JSON.parse(localStorage.getItem(RATES_KEY) || '{}') || {};
    const c = localStorage.getItem(PICK_KEY);
    if (c && (c === BASE_CURRENCY || rates[c]?.rateToBase > 0)) picked = c;
  } catch {}
}

/** Keeps the rates fresh for the next page load, and drops a choice whose currency has gone away. */
export function saveRates(list: Rate[]) {
  load();
  rates = Object.fromEntries(list.map((r) => [r.code, r]));
  try { localStorage.setItem(RATES_KEY, JSON.stringify(rates)); } catch {}
  if (picked !== BASE_CURRENCY && !(rates[picked]?.rateToBase > 0)) chooseCurrency(BASE_CURRENCY, false);
}

export function currentCurrency() { load(); return picked; }

/** Switches what every price on the screen is shown in. The page is reloaded so nothing is left in the old currency. */
export function chooseCurrency(code: string, reload = true) {
  load();
  picked = code;
  try { localStorage.setItem(PICK_KEY, code); } catch {}
  if (reload && typeof window !== 'undefined') window.location.reload();
}

/** Ringgit for one unit of a currency, or null when there is no usable rate. */
const rateOf = (code: string) => (code === BASE_CURRENCY ? 1 : rates[code]?.rateToBase > 0 ? rates[code].rateToBase : null);

/** Turns an amount in `from` into the same worth in `to`, in minor units. */
export function convert(minor: number, from: string, to: string): number | null {
  const a = rateOf(from), b = rateOf(to);
  if (a === null || b === null) return null;
  return Math.round((minor * a) / b);
}

/** Always ringgit, whatever the viewer picked: used where the saved amount itself has to be shown. */
export function baseMoney(minor: number | null | undefined) {
  if (minor === null || minor === undefined) return '-';
  return new Intl.NumberFormat('en-MY', { style: 'currency', currency: BASE_CURRENCY }).format(minor / 100);
}

/** An amount typed in one currency, written out in that currency. */
export function inCurrency(minor: number, code: string) {
  load();
  const decimals = code === BASE_CURRENCY ? 2 : rates[code]?.decimals ?? 2;
  try {
    return new Intl.NumberFormat('en-MY', { style: 'currency', currency: code, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(minor / 100);
  } catch {
    return `${code} ${(minor / 100).toFixed(decimals)}`;
  }
}

export function money(minor: number | null | undefined, from = BASE_CURRENCY) {
  if (minor === null || minor === undefined) return '-';
  load();
  const amount = from === picked ? minor : convert(minor, from, picked) ?? minor;
  const decimals = picked === BASE_CURRENCY ? 2 : rates[picked]?.decimals ?? 2;
  try {
    return new Intl.NumberFormat('en-MY', { style: 'currency', currency: picked, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount / 100);
  } catch {
    return `${picked} ${(amount / 100).toFixed(decimals)}`;
  }
}
/** "59.90" -> 5990. Returns null when not a valid amount. */
export function toMinor(input: string): number | null {
  const n = Number(input.trim());
  return input.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}
export const fromMinor = (m: number) => (m / 100).toFixed(2);
export const date = (s?: string | null) => (s ? new Date(s).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

/** Flattens the category tree into "Parent > Child" options. */
export function flattenCategories(tree: any[], prefix = ''): { id: string; label: string; depth: number; node: any }[] {
  return tree.flatMap((c) => {
    const label = prefix ? `${prefix} > ${c.name}` : c.name;
    return [{ id: c.id, label, depth: prefix ? prefix.split(' > ').length : 0, node: c }, ...flattenCategories(c.children ?? [], label)];
  });
}
