import { api } from '@/lib/api';
import { MAX_PICTURE_BYTES, PICTURE_TYPES, extOf, sendPictures } from '@/lib/pictures';
import { ZipEntry } from '@/lib/zip';
import { ZipPlan, folderFile, normName } from '@/lib/zip-layout';

const BATCH = 500;
const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export type ImportReport = {
  import: any;
  products: { folder: string; code: string; name: string; attached: number; total: number; problems: string[] }[];
  unmatched: string[];
  loose: { attached: number; problems: string[] };
};

const emptyReport = (imported: any): ImportReport => ({ import: imported, products: [], unmatched: [], loose: { attached: 0, problems: [] } });

/** A plain CSV: the products are imported and that is all. */
export async function importCsvFile(file: File | Blob, currency: string): Promise<ImportReport> {
  const form = new FormData();
  form.append('file', file instanceof File ? file : new File([file], 'products.csv', { type: 'text/csv' }));
  return emptyReport(await api<any>(`/api/import-export/products?currency=${currency}`, { form }));
}

/**
 * A zip: the CSV first, then each product folder under pictures/ is matched to a product created by that import
 * and its pictures are sent under the product's real code and attached.
 */
export async function importZip(entries: Map<string, ZipEntry>, plan: ZipPlan, currency: string, onProgress: (text: string) => void): Promise<ImportReport> {
  const find = (path: string) => {
    if (entries.has(path)) return entries.get(path)!;
    for (const [p, e] of entries) if (p.endsWith('/' + path)) return e;
    throw new Error(`"${path}" was not found in the zip`);
  };

  onProgress('Importing the products…');
  const report = await importCsvFile(await find(plan.csv!).read(), currency);
  const byName = new Map<string, { code: string; name: string }>();
  for (const c of report.import.created ?? []) byName.set(normName(c.name), { code: c.code, name: c.name });

  let step = 0;
  const folders = [...plan.folders.entries()];
  for (const [folder, paths] of folders) {
    onProgress(`Pictures ${++step} of ${folders.length}: ${folder}`);
    const product = byName.get(normName(folder));
    if (!product) { report.unmatched.push(folder); continue; }
    const row = { folder, code: product.code, name: product.name, attached: 0, total: 0, problems: [] as string[] };
    const files: File[] = [];
    const taken = new Set<number>();
    for (const path of paths) {
      const shown = path.split('/').slice(2).join('/');
      const parsed = folderFile(path, product.code);
      if ('problem' in parsed) { row.problems.push(`${shown}: ${parsed.problem}`); continue; }
      if (taken.has(parsed.position)) { row.problems.push(`${shown}: another picture already has position ${parsed.position}`); continue; }
      taken.add(parsed.position);
      const blob = await find(path).read();
      if (blob.size === 0 || blob.size > MAX_PICTURE_BYTES) { row.problems.push(`${shown}: empty, or larger than 10 MB`); continue; }
      files.push(new File([blob], parsed.filename, { type: PICTURE_TYPES[extOf(parsed.filename)] }));
    }
    if (files.length) {
      const sent = await sendPictures(files, () => {});
      for (const f of sent.failed) row.problems.push(`${f.name}: ${f.why}`);
      if (sent.ids.length) {
        const res = await api<any>('/api/products/pictures/assign', { body: { mediaIds: sent.ids } });
        for (const a of res.attached) { row.attached += a.added; row.total = a.total; }
        for (const p of res.problems) row.problems.push(`${p.filename}: ${p.problem}`);
      }
    }
    report.products.push(row);
  }

  // Pictures lying loose in pictures/ are matched by the product code in their name.
  if (plan.loose.length) {
    onProgress('Loose pictures…');
    const files: File[] = [];
    for (const path of plan.loose) {
      const blob = await find(path).read();
      const name = path.split('/').pop()!;
      if (blob.size === 0 || blob.size > MAX_PICTURE_BYTES) { report.loose.problems.push(`${name}: empty, or larger than 10 MB`); continue; }
      files.push(new File([blob], name, { type: PICTURE_TYPES[extOf(name)] }));
    }
    const sent = await sendPictures(files, () => {});
    for (const f of sent.failed) report.loose.problems.push(`${f.name}: ${f.why}`);
    for (const part of chunks(sent.ids, BATCH)) {
      const res = await api<any>('/api/products/pictures/assign', { body: { mediaIds: part } });
      report.loose.attached += res.attached.reduce((n: number, a: any) => n + a.added, 0);
      for (const p of res.problems) report.loose.problems.push(`${p.filename}: ${p.problem}`);
    }
  }
  return report;
}
