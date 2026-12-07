/**
 * Escapes one CSV cell. Also defuses spreadsheet formula injection: a cell that starts with
 * = + - @ (or a tab/CR) gets a leading apostrophe so Excel/Sheets treat it as text.
 */
export function csvCell(value: unknown, delimiter = ','): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s.includes(delimiter) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * `delimiter` is ";" for spreadsheets set to Turkish or most European languages, which read a comma file as one column.
 * `bom` puts a mark at the start so Excel reads the letters (ş, ğ, İ, ö, ü) as UTF-8 instead of guessing.
 */
export function toCsv(header: string[], rows: unknown[][], opts: { delimiter?: ',' | ';'; bom?: boolean } = {}): string {
  const d = opts.delimiter ?? ',';
  const body = [header, ...rows].map((r) => r.map((c) => csvCell(c, d)).join(d)).join('\r\n') + '\r\n';
  return opts.bom ? `﻿${body}` : body;
}

/**
 * Turns the uploaded bytes into text. UTF-8 when it is valid UTF-8; otherwise Windows-1254, which is what Excel in
 * Turkish writes for "CSV (comma delimited)". Without this a name like "Şişe" arrives as "Þiþe".
 */
export function decodeCsv(buf: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1254').decode(buf);
  }
}

/** Looks at the header line (outside quotes) and picks the separator it uses: comma, semicolon or tab. */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const head = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  const count = (ch: string) => head.split(ch).length - 1;
  const best = ([',', ';', '\t'] as const).reduce((a, b) => (count(b) > count(a) ? b : a));
  return count(best) > 0 ? best : ',';
}
