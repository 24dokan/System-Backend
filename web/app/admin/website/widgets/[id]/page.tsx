'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, Field, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { WidgetFrame } from '@/components/blocks';
import { useAuth } from '@/lib/auth';

const TABS = [['html', 'HTML'], ['css', 'CSS'], ['js', 'JavaScript']] as const;

export default function WidgetEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const edit = can('website.code');
  const w = useLoad<any>(() => api(`/api/website/widgets/${id}`), [id]);
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: '', html: '', css: '', js: '', heightPx: 300, isActive: true });
  const [tab, setTab] = useState<'html' | 'css' | 'js'>('html');
  const [applied, setApplied] = useState(f); // what the preview shows: updated with the Run button, so typing does not restart the code every key
  useEffect(() => { if (w.data) { const v = { name: w.data.name, html: w.data.html, css: w.data.css, js: w.data.js, heightPx: w.data.heightPx, isActive: w.data.isActive }; setF(v); setApplied(v); } }, [w.data]);
  if (!w.data) return w.error ? <p className="text-red-600">{w.error}</p> : <Spinner />;
  const dirty = JSON.stringify(f) !== JSON.stringify({ name: w.data.name, html: w.data.html, css: w.data.css, js: w.data.js, heightPx: w.data.heightPx, isActive: w.data.isActive });
  return (
    <>
      <PageHeader title={f.name || 'Widget'} subtitle="Runs in a sandboxed frame on the shop. See the dev kit for what the code can do."
        actions={<><Link className="btn-secondary" href="/admin/website/devkit">Dev kit</Link>
          {edit && <button className="btn-primary" disabled={busy || !dirty || f.name.trim().length < 2} onClick={async () => { if (await run(() => api(`/api/website/widgets/${id}`, { method: 'PATCH', body: f }), 'Widget saved')) w.reload(); }}>Save</button>}</>} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Code">
          <div className="space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto]">
              <Field label="Name"><input className="input" value={f.name} disabled={!edit} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label="Height (px)"><input className="input" inputMode="numeric" disabled={!edit} value={f.heightPx} onChange={(e) => setF({ ...f, heightPx: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" disabled={!edit} checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> On</label>
            </div>
            <div className="flex gap-1 border-b border-slate-200">{TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 text-sm ${tab === k ? 'border-b-2 border-brand font-semibold text-brand' : 'text-slate-600'}`}>{l}</button>)}</div>
            <textarea className="input h-80 font-mono text-xs" spellCheck={false} readOnly={!edit} value={f[tab]} onChange={(e) => setF({ ...f, [tab]: e.target.value })} aria-label={`${tab} code`} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-secondary" onClick={() => setApplied(f)}>Run preview</button>
              {edit && <button className="btn-secondary" disabled={busy || w.data.usedOn.length > 0} title={w.data.usedOn.length ? 'Remove it from pages first' : ''} onClick={async () => { if (confirm('Delete this widget?') && (await run(() => api(`/api/website/widgets/${id}`, { method: 'DELETE' }), 'Widget deleted'))) router.push('/admin/website/widgets'); }}>Delete</button>}
            </div>
            {w.data.usedOn.length > 0 && <p className="text-xs text-slate-500">Used on: {w.data.usedOn.map((p: any) => p.title).join(', ')}</p>}
          </div>
        </Card>
        <Card title="Preview (as shoppers will see it)"><div className="bg-[#f1f3f5] p-4"><WidgetFrame key={JSON.stringify(applied)} w={applied} /></div></Card>
      </div>
    </>
  );
}
