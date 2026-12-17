'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Card, PageHeader, useAction } from '@/components/ui';

const PICTURE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const MAX_PICTURE_BYTES = 10 * 1024 * 1024;
const BATCH = 500; // the server looks at this many names or pictures per request

type Check = { filename: string; ok: boolean; code?: string; position?: number; productId?: string; productName?: string; problem?: string };
type Row = Check & { file: File };

const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Sends pictures three at a time: reserve a slot, upload straight to storage, confirm. Returns the ids that made it. */
async function sendPictures(files: File[], onProgress: (done: number) => void) {
  const ids: string[] = [];
  const failed: { name: string; why: string }[] = [];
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
        ids.push(slot.id);
      } catch (e: any) {
        failed.push({ name: file.name, why: e.message || 'the upload failed' });
      }
      onProgress(++done);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { ids, failed };
}

export default function BulkPictures() {
  const { busy, run } = useAction();
  const pictures = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [ignored, setIgnored] = useState(0);
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState<{ attached: any[]; problems: { filename: string; problem: string }[]; notSent: { name: string; why: string }[] } | null>(null);

  const choose = async (list: FileList | null) => {
    if (!list?.length) return;
    setResult(null);
    const all = Array.from(list);
    const pics = all.filter((f) => PICTURE_TYPES[f.name.split('.').pop()?.toLowerCase() ?? '']);
    setIgnored(all.length - pics.length);
    const checked = await run(async () => {
      const out: Row[] = [];
      for (const part of chunks(pics, BATCH)) {
        const r = await api<{ files: Check[] }>('/api/products/pictures/check', { body: { filenames: part.map((f) => f.name) } });
        r.files.forEach((c, i) => {
          const f = part[i];
          out.push(f.size <= 0 || f.size > MAX_PICTURE_BYTES ? { ...c, ok: false, problem: 'Empty, or larger than 10 MB', file: f } : { ...c, file: f });
        });
      }
      return out;
    });
    setRows(checked ?? []);
    if (pictures.current) pictures.current.value = '';
    if (folder.current) folder.current.value = '';
  };

  const good = rows.filter((r) => r.ok);
  const bad = rows.filter((r) => !r.ok);

  const send = async () => {
    const r = await run(async () => {
      const { ids, failed } = await sendPictures(good.map((g) => g.file), (n) => setProgress(`Uploading ${n} of ${good.length}…`));
      setProgress('Attaching to products…');
      const attached: any[] = [];
      const problems: { filename: string; problem: string }[] = [];
      for (const part of chunks(ids, BATCH)) {
        const res = await api<any>('/api/products/pictures/assign', { body: { mediaIds: part } });
        attached.push(...res.attached);
        problems.push(...res.problems);
      }
      return { attached, problems, notSent: failed };
    });
    setProgress('');
    if (r) { setResult(r); setRows([]); setIgnored(0); }
  };

  return (
    <>
      <PageHeader title="Bulk pictures" subtitle="Upload many pictures at once. Each one finds its product by the code in its file name." />

      <Card title="How to name your pictures">
        <p className="text-sm text-slate-600">Name every picture like this:</p>
        <p className="my-2 rounded-md bg-slate-100 px-3 py-2 font-mono text-sm">imageName_productCode_position.jpg</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li><b>imageName</b> is anything you like, such as <code>front</code> or <code>blue-shirt</code>.</li>
          <li><b>productCode</b> is the code shown next to the product in <Link className="text-brand underline" href="/seller/products">My products</Link>, for example <code>P0001</code>. Capital letters do not matter.</li>
          <li><b>position</b> is the number in the picture row of the product: 1 is the cover, then 2, 3 and so on, up to 10.</li>
        </ul>
        <p className="mt-3 text-sm text-slate-600">
          Example: <code>front_P0001_1.jpg</code> becomes the cover of product P0001, and <code>back_P0001_2.jpg</code> its second picture.
          A picture replaces whatever is in that position now. Positions you do not send are left alone.
        </p>
        <p className="mt-2 text-xs text-slate-400">Works for products that are drafts, were rejected, or are waiting for their first review (such as imported ones). Live products are not changed here.</p>
      </Card>

      <Card title="Choose the pictures" className="mt-5">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={pictures} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => choose(e.target.files)} />
          <input ref={folder} type="file" multiple className="hidden" onChange={(e) => choose(e.target.files)} {...({ webkitdirectory: '' } as any)} />
          <button className="btn-secondary" disabled={busy} onClick={() => pictures.current?.click()}>Choose pictures</button>
          <button className="btn-secondary" disabled={busy} onClick={() => folder.current?.click()}>Choose a folder</button>
          {progress && <span className="text-sm text-slate-500">{progress}</span>}
        </div>
        {ignored > 0 && <p className="mt-2 text-xs text-slate-500">{ignored} other file{ignored === 1 ? '' : 's'} left out because they are not pictures.</p>}
      </Card>

      {rows.length > 0 && (
        <Card title={`${good.length} ready, ${bad.length} with a problem`} className="mt-5" actions={
          <button className="btn-primary" disabled={busy || good.length === 0} onClick={send}>{busy ? 'Working…' : `Upload ${good.length} picture${good.length === 1 ? '' : 's'}`}</button>
        }>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">File</th><th className="pr-3">Product</th><th className="pr-3">Position</th><th>Result</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[...bad, ...good].map((r, i) => (
                  <tr key={i} className={r.ok ? '' : 'bg-red-50'}>
                    <td className="py-2 pr-3 font-mono text-xs">{r.filename}</td>
                    <td className="pr-3">{r.ok ? <><span className="font-mono text-xs text-slate-500">{r.code}</span> {r.productName}</> : <span className="text-slate-400">{r.code ?? '-'}</span>}</td>
                    <td className="pr-3">{r.position ?? '-'}</td>
                    <td>{r.ok ? <span className="text-emerald-700">OK</span> : <span className="text-red-800">{r.problem}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {bad.length > 0 && <p className="mt-3 text-xs text-slate-500">Pictures with a problem are not uploaded. Rename them and choose them again.</p>}
        </Card>
      )}

      {result && (
        <Card title={`${result.attached.length} product${result.attached.length === 1 ? '' : 's'} updated`} className="mt-5">
          {result.attached.length > 0 && (
            <ul className="text-sm">{result.attached.map((a: any) => (
              <li key={a.productId}>
                <Link className="text-brand hover:underline" href={`/seller/products/${a.productId}`}><span className="font-mono text-xs">{a.code}</span> {a.productName}</Link>
                {' '}— {a.added} picture{a.added === 1 ? '' : 's'} added, {a.total} in total
              </li>
            ))}</ul>
          )}
          {(result.problems.length > 0 || result.notSent.length > 0) && (
            <div className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-900">
              <b>{result.problems.length + result.notSent.length} not attached</b>
              <ul className="mt-1 list-disc pl-5">
                {result.notSent.map((f, i) => <li key={`n${i}`}>{f.name}: {f.why}</li>)}
                {result.problems.map((f, i) => <li key={`p${i}`}>{f.filename}: {f.problem}</li>)}
              </ul>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
