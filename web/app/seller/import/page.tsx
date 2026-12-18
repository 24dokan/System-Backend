'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api, download } from '@/lib/api';
import { currentCurrency } from '@/lib/format';
import { useActiveCurrencies } from '@/components/currency';
import { Card, PageHeader, useAction } from '@/components/ui';

const PICTURE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

type Sent = { name: string; ok: boolean; why?: string };

/** Uploads pictures three at a time. Each one is reserved, sent straight to storage, then confirmed. */
async function sendPictures(files: File[], onProgress: (done: number) => void): Promise<Sent[]> {
  const out: Sent[] = [];
  let next = 0, done = 0;
  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      try {
        const slot = await api<any>('/api/media/upload-url', { body: { filename: file.name, mimeType: PICTURE_TYPES[ext], sizeBytes: file.size } });
        const res = await fetch(slot.uploadUrl, { method: slot.method, headers: slot.headers, body: file });
        if (!res.ok) throw new Error(`the upload failed (${res.status})`);
        await api(`/api/media/${slot.id}/confirm`, { method: 'POST' });
        out.push({ name: file.name, ok: true });
      } catch (e: any) {
        out.push({ name: file.name, ok: false, why: e.message || 'the upload failed' });
      }
      onProgress(++done);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

export default function ImportPage() {
  const { busy, run } = useAction();
  const file = useRef<HTMLInputElement>(null);
  const pictures = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<any>(null);
  const currencies = useActiveCurrencies();
  const [picked, setPicked] = useState<string | null>(null);
  // Spreadsheets set to Turkish (and most European languages) expect semicolons between columns.
  const [semicolons, setSemicolons] = useState(() => typeof navigator !== 'undefined' && /^(tr|de|fr|es|it|pt|nl|pl)/i.test(navigator.language));
  const [progress, setProgress] = useState('');
  const [sent, setSent] = useState<Sent[]>([]);
  const [ignored, setIgnored] = useState(0);

  const wanted = picked ?? currentCurrency();
  const currency = currencies.some((c) => c.code === wanted) ? wanted : 'MYR';
  const options: { code: string; name?: string }[] = currencies.length ? currencies : [{ code: 'MYR', name: 'Malaysian ringgit' }];
  const flavour = `currency=${currency}&semicolons=${semicolons}`;

  const upload = async () => {
    const f = file.current?.files?.[0];
    if (!f) return run(async () => { throw new Error('Choose a CSV file first'); });
    const form = new FormData(); form.append('file', f);
    const r = await run(() => api(`/api/import-export/products?currency=${currency}`, { form }));
    if (r) { setResult(r); if (file.current) file.current.value = ''; }
  };

  const uploadPictures = async (list: FileList | null) => {
    if (!list?.length) return;
    const all = Array.from(list);
    // A folder holds other things too (Thumbs.db, notes). Anything that is not a picture is left out, and counted.
    const pics = all.filter((f) => PICTURE_TYPES[f.name.split('.').pop()?.toLowerCase() ?? '']);
    setIgnored(all.length - pics.length);
    const usable = pics.filter((f) => f.size > 0 && f.size <= MAX_PICTURE_BYTES);
    const skipped: Sent[] = pics.filter((f) => !usable.includes(f)).map((f) => ({ name: f.name, ok: false, why: 'empty, or larger than 10 MB' }));
    const results = await run(() => sendPictures(usable, (n) => setProgress(`Uploading ${n} of ${usable.length}…`)));
    setProgress('');
    setSent([...(results ?? []), ...skipped]);
    if (pictures.current) pictures.current.value = '';
    if (folder.current) folder.current.value = '';
  };
  const okCount = sent.filter((s) => s.ok).length;
  const failed = sent.filter((s) => !s.ok);

  return (
    <>
      <PageHeader title="Import / export" subtitle="Add many products at once with a CSV file, pictures included." />

      <p className="mb-4 rounded-md bg-slate-100 p-3 text-sm text-slate-600">
        Have the CSV and the pictures together? <Link className="font-medium text-brand underline" href="/seller/import-zip">Import a zip</Link> does it all in one step.
      </p>

      <Card title="1. Choose the currency of your prices">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="price-currency" className="text-slate-600">The prices in my file are in</label>
          <select id="price-currency" className="input w-auto" value={currency} onChange={(e) => setPicked(e.target.value)}>
            {options.map((c) => <option key={c.code} value={c.code}>{c.name ? `${c.code} · ${c.name}` : c.code}</option>)}
          </select>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Every row without its own <code>currency</code> is read in {currency}. To mix currencies in one file, write a code such as <code>TRY</code> or <code>MYR</code> in the
          <code> currency</code> column of that row. The system keeps prices in Malaysian ringgit, so each price is converted once, at today&apos;s rate, when it is imported.
          Shoppers then see it in whichever currency they pick.
        </p>
        <p className="mt-2 text-sm text-slate-600">Write prices as plain numbers: <code>349.90</code> or <code>349,90</code>, and <code>1299</code> or <code>1.299,00</code> for a thousand and up. Leave out ₺, TL and RM.</p>
      </Card>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Card title="Get the template">
          <p className="mb-3 text-sm text-slate-600">One row per variation. Rows with the same <code>product_key</code> belong to one product. Imported products are sent for review as pending.</p>
          <label className="mb-3 flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={semicolons} onChange={(e) => setSemicolons(e.target.checked)} />
            <span>My Excel puts everything in one column when I open a CSV (Turkish and many European settings). Use semicolons.</span>
          </label>
          <button className="btn-secondary" onClick={() => run(() => download(`/api/import-export/template.csv?${flavour}`, 'products-template.csv'))}>Download template</button>
        </Card>
        <Card title="Export your products">
          <p className="mb-3 text-sm text-slate-600">Download all your products in the same format, with prices in {currency} and the names of their pictures.</p>
          <button className="btn-secondary" onClick={() => run(() => download(`/api/import-export/products.csv?${flavour}`, 'products.csv'))}>Export CSV</button>
        </Card>
      </div>

      <Card title="2. Upload the pictures (optional)" className="mt-5">
        <p className="mb-3 text-sm text-slate-600">
          Choose all the pictures for this batch at once, or a whole folder. In the template&apos;s <code>images</code> column write the file names of each product&apos;s pictures, separated by
          <code> |</code>, for example <code>tshirt-front.jpg|tshirt-back.jpg</code>. The first one is the cover. Capital letters do not matter. Do this step before step 3.
        </p>
        <p className="mb-3 text-sm text-slate-600">
          Easier: after the import, use <Link className="text-brand underline" href="/seller/pictures">Bulk pictures</Link>. Name each picture <code>imageName_productCode_position.jpg</code> and it is attached to the product with that code. The <code>product_key</code> you write in the file becomes the product&apos;s code.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={pictures} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => uploadPictures(e.target.files)} />
          <input ref={folder} type="file" multiple className="hidden" onChange={(e) => uploadPictures(e.target.files)} {...({ webkitdirectory: '' } as any)} />
          <button className="btn-secondary" disabled={busy} onClick={() => pictures.current?.click()}>Choose pictures</button>
          <button className="btn-secondary" disabled={busy} onClick={() => folder.current?.click()}>Choose a folder</button>
          {progress && <span className="text-sm text-slate-500">{progress}</span>}
        </div>
        {(sent.length > 0 || ignored > 0) && (
          <div className="mt-3 text-sm">
            <p className="text-emerald-700">{okCount} picture{okCount === 1 ? '' : 's'} uploaded and ready to use.{ignored > 0 && <span className="text-slate-500"> {ignored} other file{ignored === 1 ? '' : 's'} left out because they are not pictures.</span>}</p>
            {failed.length > 0 && (
              <div className="mt-2 rounded-md bg-red-50 p-3 text-red-900">
                <b>{failed.length} not uploaded</b>
                <ul className="mt-1 list-disc pl-5">{failed.map((f, i) => <li key={i}>{f.name}: {f.why}</li>)}</ul>
              </div>
            )}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">Pictures up to 10 MB each (JPEG, PNG, WebP, GIF), up to 10 per product. A name uploaded twice uses the newest picture.</p>
      </Card>

      <Card title="3. Upload the CSV file" className="mt-5">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={file} type="file" accept=".csv,text/csv" className="text-sm" />
          <button className="btn-primary" disabled={busy} onClick={upload}>{busy ? 'Importing…' : `Import (prices in ${currency})`}</button>
        </div>
        <p className="mt-2 text-xs text-slate-400">Comma or semicolon files both work, and so do Turkish letters.</p>
      </Card>

      {result && (
        <Card title={`Result: ${result.createdCount} created, ${result.rejectedCount} rejected (${result.rows} rows)`} className="mt-5">
          <p className="mb-3 text-xs text-slate-500">Prices without their own currency were read as {result.priceCurrency}.</p>
          {result.created.length > 0 && (
            <div className="mb-4"><div className="mb-1 text-sm font-medium text-emerald-700">Created</div>
              <ul className="text-sm">{result.created.map((c: any) => (
                <li key={c.productId}>{c.key} — {c.skuCount} variation(s){c.pictureCount > 0 ? `, ${c.pictureCount} picture(s)` : ''} — {c.draft ? 'saved as a draft (waiting for new options to be approved)' : 'sent for review'}</li>
              ))}</ul>
              {result.draftCount > 0 && <p className="mt-2 text-xs text-slate-500">Drafts use options the team has not approved yet. Once approved, open each draft and submit it.</p>}</div>
          )}
          {result.rejected.length > 0 && (
            <div><div className="mb-1 text-sm font-medium text-red-700">Rejected</div>
              {result.rejected.map((r: any, i: number) => (
                <div key={i} className="mb-2 rounded-md bg-red-50 p-3 text-sm"><b>{r.key ?? '(no product_key)'}</b>
                  <ul className="mt-1 list-disc pl-5 text-red-900">{r.errors.map((e: string, j: number) => <li key={j}>{e}</li>)}</ul></div>
              ))}</div>
          )}
        </Card>
      )}
    </>
  );
}
