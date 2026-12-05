export const BASE_CURRENCY = 'MYR';
/** The starting list, copied into the database by the migration. From then on admin manages the list in the back office. */
export const CURRENCIES = [
  { code: 'MYR', name: 'Malaysian ringgit', symbol: 'RM', decimals: 2 },
  { code: 'SGD', name: 'Singapore dollar', symbol: 'S$', decimals: 2 },
  { code: 'USD', name: 'US dollar', symbol: '$', decimals: 2 },
  { code: 'IDR', name: 'Indonesian rupiah', symbol: 'Rp', decimals: 0 },
  { code: 'THB', name: 'Thai baht', symbol: '฿', decimals: 2 },
  { code: 'CNY', name: 'Chinese yuan', symbol: '¥', decimals: 2 },
] as const;

export const isKnownCurrency = (c: string) => CURRENCIES.some((x) => x.code === c);

/** Converts an amount in sen of `from` into the base currency, using the rate of 1 unit of `from` in base. Rounds to the nearest sen. */
export function toBase(amountMinor: number, rateToBase: number): number {
  return Math.round(amountMinor * rateToBase);
}
export function fromBase(amountMinor: number, rateToBase: number): number {
  if (!(rateToBase > 0)) throw new Error('Exchange rate must be above zero');
  return Math.round(amountMinor / rateToBase);
}

/** Converts between any two currencies through the base currency. `rates` is the value of 1 unit of each currency in base. */
export function convertMinor(amountMinor: number, from: string, to: string, rates: Record<string, number>): number {
  if (from === to) return amountMinor;
  const a = rates[from], b = rates[to];
  if (!(a > 0) || !(b > 0)) throw new Error(`No exchange rate for ${!(a > 0) ? from : to}`);
  return Math.round((amountMinor * a) / b);
}
