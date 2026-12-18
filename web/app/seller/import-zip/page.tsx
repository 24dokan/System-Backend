'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { currentCurrency } from '@/lib/format';
import { useActiveCurrencies } from '@/components/currency';
import { Card, PageHeader, useAction } from '@/components/ui';
import { MAX_PICTURE_BYTES, PICTURE_TYPES, extOf, sendPictures } from '@/lib/pictures';
import { ZipEntry, readZip } from '@/lib/zip';
import { folderFile, normName, planZip, ZipPlan } from '@/lib/zip-layout';

const BATCH = 500;
const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

type Report = {
  import: any;
  products: { folder: string; code: string; name: string; attached: number; total: number; problems: string[] }[];
  unmatched: string[];
  loose: { attached: number; problems: string[] };
};

export default function ImportZip() {
  const { busy, run } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const currencies = useActiveCurrencies();
  const [picked, setPicked] = useState<string | null>(null);
  const [zip, setZip] = useState<{ name: string; entries: Map<string, ZipEntry>; plan: ZipPlan } | null>(null);
  const [progress, setProgress] = useState('');
  const [report, setReport] = useState<Report | null>(null);

  const wanted = picked ?? currentCurrency();
  const currency = currencies.some((c) => c.code === wanted) ? wanted : 'MYR';
  const options: { code: string; name?: string }[] = currencies.length ? currencies : [{ code: 'MYR', name: 'Malaysian ringgit' }];

  const choose = async (f: File | undefined) => {
    setReport(null); setZip(null);
    if (!f) return;
    const read = await run(async () => {
      const list = await readZip(f);
      const plan = planZip(list.map((e) => e.path));
      // planZip may have removed a wrapping folder, so look entries up by the end of their path.
      const entries = new Map<string, ZipEntry>();
      for (const e of list) entries.set(e.path, e);
      return { name: f.name, entries, plan };
    });
    if (read) setZip(read);
    if (input.current) input.current.value = '';
  };

  const find = (entries: Map<string, ZipEntry>, path: string) => {
    if (entries.has(path)) return entries.get(path)!;
    for (const [p, e] of entries) if (p.endsWith('/' + path)) return e;
    throw new Error(`"${path}" was not found in the zip`);
  };

  const start = async () => {
    if (!zip?.plan.csv) return;
    const { entries, plan } = zip;
    const r = await run(async (): Promise<Report> => {
      // 1. The products, without pictures.
      setProgress('Importing the products…');
      const csv = await find(entries, plan.csv!).read();
      const form = new FormData();
      form.append('file', new File([csv], 'products.csv', { type: 'text/csv' }));
      const imported = await api<any>(`/api/import-export/products?currency=${currency}`, { form });
      const byName = new Map<string, { code: string; name: string }>();
      for (const c of imported.created ?? []) byName.set(normName(c.name), { code: c.code, name: c.name });

      const report: Report = { import: imported, products: [], unmatched: [], loose: { attached: 0, problems: [] } };

      // 2. One folder per product: send its pictures under the product's real code, then attach them.
      let step = 0;
      const folders = [...plan.folders.entries()];
      for (const [folder, paths] of folders) {
        setProgress(`Pictures ${++step} of ${folders.length}: ${folder}`);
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
          const blob = await find(entries, path).read();
          taken.add(parsed.position);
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

      // 3. Pictures lying loose in the pictures folder are matched by the product code in their name.
      if (plan.loose.length) {
        setProgress('Loose pictures…');
        const files: File[] = [];
        for (const path of plan.loose) {
          const blob = await find(entries, path).read();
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
    });
    setProgress('');
    if (r) setReport(r);
  };

  const plan = zip?.plan;
  const pictureCount = plan ? [...plan.folders.values()].reduce((n, l) => n + l.length, 0) + plan.loose.length : 0;

  return (
    <>
      <PageHeader title="Import a zip" subtitle="Products and their pictures in one file." />

      <Card title="How to prepare the zip">
        <pre className="overflow-x-auto rounded-md bg-slate-100 p-3 text-xs leading-5">{`products.zip
├─ products.csv                      the filled template (leave the images column empty)
└─ pictures/
   ├─ Bioxcin Forte Shampoo 300 ml/   a folder named exactly like the product name in the CSV
   │   ├─ bottle_BX-002_1.jpg         imageName_productCode_position
   │   └─ box_BX-002_2.jpg
   └─ Black Garlic Shampoo/
       └─ front_BX-003_1.jpg`}</pre>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>The CSV must sit at the top of the zip, next to the <b>pictures</b> folder. No pictures folder is fine: the products are imported without pictures.</li>
          <li>The folder tells us which product the pictures belong to, so what matters in a file name is the <b>position</b> at the end (1 is the cover, up to 10). Capital letters, extra spaces and characters a folder cannot hold (<code>/ : ? *</code>) are ignored when matching names.</li>
          <li>The products are imported first, so a folder only finds a product that was created by this import. Products that were rejected get no pictures, and the result lists them.</li>
          <li>Prefer to import the CSV alone and add pictures later? Use <Link className="text-brand underline" href="/seller/import">Import / export</Link> and <Link className="text-brand underline" href="/seller/pictures">Bulk pictures</Link>.</li>
        </ul>
      </Card>

      <Card title="Choose the zip" className="mt-5">
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="zip-currency" className="text-slate-600">Prices in my CSV are in</label>
          <select id="zip-currency" className="input w-auto" value={currency} onChange={(e) => setPicked(e.target.value)}>
            {options.map((c) => <option key={c.code} value={c.code}>{c.name ? `${c.code} · ${c.name}` : c.code}</option>)}
          </select>
          <span className="text-xs text-slate-400">A currency written on a row wins.</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
          <button className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>Choose a zip file</button>
          {zip && !plan?.problem && <button className="btn-primary" disabled={busy} onClick={start}>{busy ? 'Working…' : `Import products and ${pictureCount} picture${pictureCount === 1 ? '' : 's'}`}</button>}
          {progress && <span className="text-sm text-slate-500">{progress}</span>}
        </div>
        {zip && (
          <div className="mt-3 text-sm">
            <p className="text-slate-700"><b>{zip.name}</b></p>
            {plan?.problem
              ? <p className="mt-1 rounded-md bg-red-50 p-3 text-red-900">{plan.problem}</p>
              : <ul className="mt-1 list-disc pl-5 text-slate-600">
                  <li>CSV: {plan!.csv}</li>
                  <li>{plan!.folders.size} product folder{plan!.folders.size === 1 ? '' : 's'}, {pictureCount} picture{pictureCount === 1 ? '' : 's'}{plan!.loose.length > 0 && ` (${plan!.loose.length} loose, matched by the code in the file name)`}</li>
                  {plan!.ignored > 0 && <li className="text-slate-400">{plan!.ignored} other file{plan!.ignored === 1 ? '' : 's'} left out</li>}
                </ul>}
          </div>
        )}
      </Card>

      {report && (
        <Card title={`Result: ${report.import.createdCount} product${report.import.createdCount === 1 ? '' : 's'} created, ${report.import.rejectedCount} rejected`} className="mt-5">
          {report.import.rejected.length > 0 && (
            <div className="mb-4">
              <div className="mb-1 text-sm font-medium text-red-700">Rejected products</div>
              {report.import.rejected.map((r: any, i: number) => (
                <div key={i} className="mb-2 rounded-md bg-red-50 p-3 text-sm"><b>{r.key ?? '(no product_key)'}</b>
                  <ul className="mt-1 list-disc pl-5 text-red-900">{r.errors.map((e: string, j: number) => <li key={j}>{e}</li>)}</ul></div>
              ))}
            </div>
          )}
          {report.products.length > 0 && (
            <div className="mb-4">
              <div className="mb-1 text-sm font-medium text-emerald-700">Pictures</div>
              <ul className="text-sm">{report.products.map((p) => (
                <li key={p.folder} className="mb-1">
                  <span className="font-mono text-xs text-slate-500">{p.code}</span> {p.name} — {p.attached} picture{p.attached === 1 ? '' : 's'} added{p.total ? `, ${p.total} in total` : ''}
                  {p.problems.length > 0 && <ul className="ml-4 list-disc text-red-800">{p.problems.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                </li>
              ))}</ul>
            </div>
          )}
          {report.unmatched.length > 0 && (
            <div className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              <b>{report.unmatched.length} folder{report.unmatched.length === 1 ? '' : 's'} matched no imported product</b>
              <ul className="mt-1 list-disc pl-5">{report.unmatched.map((f) => <li key={f}>{f}</li>)}</ul>
              <p className="mt-1 text-xs">The folder name must be the product name in the CSV, and that product must have been imported just now.</p>
            </div>
          )}
          {(report.loose.attached > 0 || report.loose.problems.length > 0) && (
            <div className="text-sm">
              <div className="font-medium text-slate-700">Loose pictures: {report.loose.attached} added</div>
              {report.loose.problems.length > 0 && <ul className="list-disc pl-5 text-red-800">{report.loose.problems.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">Imported products wait for review as pending. <Link className="text-brand underline" href="/seller/products">See your products</Link></p>
        </Card>
      )}
    </>
  );
}
