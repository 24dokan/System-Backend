'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { download } from '@/lib/api';
import { currentCurrency } from '@/lib/format';
import { useActiveCurrencies } from '@/components/currency';
import { Card, PageHeader, useAction } from '@/components/ui';
import { ZipEntry, readZip } from '@/lib/zip';
import { ZipPlan, planZip } from '@/lib/zip-layout';
import { ImportReport, importCsvFile, importZip } from '@/lib/zip-import';

type Chosen =
  | { kind: 'csv'; file: File }
  | { kind: 'zip'; file: File; entries: Map<string, ZipEntry>; plan: ZipPlan };

export default function ImportExport() {
  const { busy, run } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const currencies = useActiveCurrencies();
  const [picked, setPicked] = useState<string | null>(null);
  // Spreadsheets set to Turkish (and most European languages) expect semicolons between columns.
  const [semicolons, setSemicolons] = useState(() => typeof navigator !== 'undefined' && /^(tr|de|fr|es|it|pt|nl|pl)/i.test(navigator.language));
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [progress, setProgress] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);

  const wanted = picked ?? currentCurrency();
  const currency = currencies.some((c) => c.code === wanted) ? wanted : 'MYR';
  const options: { code: string; name?: string }[] = currencies.length ? currencies : [{ code: 'MYR', name: 'Malaysian ringgit' }];
  const flavour = `currency=${currency}&semicolons=${semicolons}`;

  // The file decides what happens: a .zip is products with pictures, a .csv is products alone.
  const choose = async (f: File | undefined) => {
    setReport(null); setChosen(null);
    if (!f) return;
    if (/\.zip$/i.test(f.name)) {
      const read = await run(async () => {
        const list = await readZip(f);
        const entries = new Map<string, ZipEntry>(list.map((e) => [e.path, e]));
        return { kind: 'zip' as const, file: f, entries, plan: planZip(list.map((e) => e.path)) };
      });
      if (read) setChosen(read);
    } else if (/\.csv$/i.test(f.name) || f.type === 'text/csv') {
      setChosen({ kind: 'csv', file: f });
    } else {
      await run(async () => { throw new Error('Choose a .csv file, or a .zip with the CSV and a pictures folder'); });
    }
    if (input.current) input.current.value = '';
  };

  const start = async () => {
    if (!chosen) return;
    const r = await run(() => chosen.kind === 'zip'
      ? importZip(chosen.entries, chosen.plan, currency, setProgress)
      : importCsvFile(chosen.file, currency));
    setProgress('');
    if (r) { setReport(r); setChosen(null); }
  };

  const plan = chosen?.kind === 'zip' ? chosen.plan : null;
  const pictureCount = plan ? [...plan.folders.values()].reduce((n, l) => n + l.length, 0) + plan.loose.length : 0;
  const withPictures = !!plan && pictureCount > 0;
  const canGo = chosen && !(plan && plan.problem);

  return (
    <>
      <PageHeader title="Import / export" subtitle="Add many products at once, or take your catalogue out." />

      <Card title="Import products">
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="price-currency" className="text-slate-600">Prices in my file are in</label>
          <select id="price-currency" className="input w-auto" value={currency} onChange={(e) => setPicked(e.target.value)}>
            {options.map((c) => <option key={c.code} value={c.code}>{c.name ? `${c.code} · ${c.name}` : c.code}</option>)}
          </select>
          <span className="text-xs text-slate-400">A currency written on a row wins.</span>
        </div>
        <p className="mb-4 rounded-md bg-slate-50 p-3 text-xs text-slate-600">Already have the product? A <b>product_key</b> that matches one of your product codes <b>updates</b> that product instead of creating a new one: name, description, category and the price of each variation. Changes to live products wait for the team to approve them. Pictures and new variations are not changed by an update.</p>

        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept=".csv,.zip,text/csv,application/zip" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
          <button className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>Choose a file (.csv or .zip)</button>
          {canGo && (
            <button className="btn-primary" disabled={busy} onClick={start}>
              {busy ? 'Working…' : withPictures ? `Import products and ${pictureCount} picture${pictureCount === 1 ? '' : 's'}` : 'Import products'}
            </button>
          )}
          {progress && <span className="text-sm text-slate-500">{progress}</span>}
        </div>

        {chosen && (
          <div className="mt-3 text-sm">
            <p className="font-medium text-slate-800">{chosen.file.name}</p>
            {plan?.problem ? <p className="mt-1 rounded-md bg-red-50 p-3 text-red-900">{plan.problem}</p> : (
              <ul className="mt-1 list-disc pl-5 text-slate-600">
                {chosen.kind === 'csv'
                  ? <li>A CSV file: the products are imported without pictures. You can add pictures afterwards with <Link className="text-brand underline" href="/seller/pictures">Bulk pictures</Link>.</li>
                  : <>
                      <li>Products from <b>{plan!.csv}</b></li>
                      <li>{withPictures
                        ? <>{plan!.folders.size} product folder{plan!.folders.size === 1 ? '' : 's'}, {pictureCount} picture{pictureCount === 1 ? '' : 's'}{plan!.loose.length > 0 && ` (${plan!.loose.length} loose, matched by the code in the file name)`}</>
                        : 'No pictures folder found, so the products are imported without pictures.'}</li>
                      {plan!.ignored > 0 && <li className="text-slate-400">{plan!.ignored} other file{plan!.ignored === 1 ? '' : 's'} left out</li>}
                    </>}
              </ul>
            )}
          </div>
        )}

        {report && <Result report={report} />}
      </Card>

      <Card title="Export products" className="mt-5">
        <p className="mb-3 text-sm text-slate-600">Download all your products in the same format, with prices in {currency} and each product&apos;s code as its <code>product_key</code>.</p>
        <button className="btn-secondary" onClick={() => run(() => download(`/api/import-export/products.csv?${flavour}`, 'products.csv'))}>Export CSV</button>
      </Card>

      <details className="card mt-5 p-0">
        <summary className="cursor-pointer select-none px-5 py-4 text-sm font-semibold text-slate-800">Template and guide</summary>
        <div className="space-y-4 border-t border-slate-100 px-5 py-4 text-sm text-slate-600">
          <div>
            <label className="mb-3 flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={semicolons} onChange={(e) => setSemicolons(e.target.checked)} />
              <span>My Excel puts everything in one column when I open a CSV (Turkish and many European settings). Use semicolons.</span>
            </label>
            <button className="btn-secondary" onClick={() => run(() => download(`/api/import-export/template.csv?${flavour}`, 'products-template.csv'))}>Download the template</button>
          </div>

          <div>
            <b className="text-slate-800">The CSV</b>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>One row per variation. Rows with the same <code>product_key</code> belong to one product, and the <code>product_key</code> becomes the product&apos;s code (letters, digits and hyphens, for example <code>P0001</code>).</li>
              <li>Write prices as plain numbers: <code>349.90</code> or <code>349,90</code>. Leave out ₺, TL and RM. A <code>currency</code> code on a row (<code>TRY</code>, <code>EUR</code>) wins over the one chosen above. Each price is converted to ringgit once, at today&apos;s rate.</li>
              <li>Imported products are sent for review as pending.</li>
            </ul>
          </div>

          <div>
            <b className="text-slate-800">Products with pictures: one zip</b>
            <pre className="mt-2 overflow-x-auto rounded-md bg-slate-100 p-3 text-xs leading-5">{`products.zip
├─ products.csv                      the filled template
└─ pictures/
   ├─ Bioxcin Forte Shampoo 300 ml/   a folder named exactly like the product name in the CSV
   │   ├─ bottle_BX-002_1.jpg         imageName_productCode_position
   │   └─ box_BX-002_2.jpg
   └─ Black Garlic Shampoo/
       └─ front_BX-003_1.jpg`}</pre>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>The CSV sits at the top of the zip, next to the <b>pictures</b> folder. Leave the <code>images</code> column empty.</li>
              <li>The folder says which product its pictures belong to. In a file name only the <b>position</b> at the end matters: 1 is the cover, up to 10. Capitals, extra spaces and characters a folder cannot hold (<code>/ : ? *</code>) are ignored when matching names.</li>
              <li>A folder only finds products created by this import. Pictures for products you already have go through <Link className="text-brand underline" href="/seller/pictures">Bulk pictures</Link>.</li>
              <li>Pictures: JPEG, PNG, WebP or GIF, up to 10 MB each. No pictures folder? Then the products are imported without pictures.</li>
            </ul>
          </div>
        </div>
      </details>
    </>
  );
}

function Result({ report }: { report: ImportReport }) {
  const imp = report.import;
  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
      <h3 className="mb-1 text-sm font-semibold text-slate-900">Result: {imp.createdCount} created, {imp.updatedCount ?? 0} updated, {imp.unchangedCount ?? 0} already up to date, {imp.rejectedCount} rejected ({imp.rows} rows)</h3>
      <p className="mb-3 text-xs text-slate-500">Prices without their own currency were read as {imp.priceCurrency}. Imported products wait for review as pending. {imp.draftCount > 0 && `${imp.draftCount} use options the team has not approved yet and were saved as drafts. `}<Link className="text-brand underline" href="/seller/products">See your products</Link></p>

      {(imp.updated ?? []).length > 0 && (
        <div className="mb-4">
          <div className="mb-1 text-sm font-medium text-emerald-700">Updated products</div>
          {imp.updated.map((u: any) => (
            <div key={u.productId} className="mb-2 rounded-md bg-emerald-50 p-3 text-sm"><span className="font-mono text-xs text-slate-500">{u.code}</span> <b>{u.name}</b>
              {u.changes.length > 0 && <div className="text-emerald-900">Changed: {u.changes.join(', ')}.{u.pendingReview && ' These changes are waiting for the team to approve before they go live.'}</div>}
              {u.notes.length > 0 && <ul className="mt-1 list-disc pl-5 text-amber-900">{u.notes.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>}</div>
          ))}
        </div>
      )}
      {imp.rejected.length > 0 && (
        <div className="mb-4">
          <div className="mb-1 text-sm font-medium text-red-700">Rejected</div>
          {imp.rejected.map((r: any, i: number) => (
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
              <span className="font-mono text-xs text-slate-500">{p.code}</span> {p.name}: {p.attached} picture{p.attached === 1 ? '' : 's'} added{p.total ? `, ${p.total} in total` : ''}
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
    </div>
  );
}
