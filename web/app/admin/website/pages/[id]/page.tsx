'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { BLOCK_INFO, BlockFields, describe } from '@/components/builder';
import { BuiltinEditor, EDITABLE_PARTS } from '@/components/BuiltinEditor';
import { PageView } from '@/components/blocks';
import { flattenCategories } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { withBase } from '@/lib/base';

export default function Builder() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const manage = can('website.manage');
  const page = useLoad<any>(() => api(`/api/website/pages/${id}`), [id]);
  const preview = useLoad<any>(() => api(`/api/website/pages/${id}/preview`), [id]);
  const cats = useLoad<any[]>(() => api('/api/categories'), []);
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'), []);
  const widgets = useLoad<any[]>(() => api('/api/website/widgets'), []);
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<any | null>(null); // { id?, type, title, config }
  const [dragId, setDragId] = useState<string | null>(null);
  const [settings, setSettings] = useState({ title: '', slug: '', metaTitle: '', metaDescription: '' });
  useEffect(() => { if (page.data) setSettings({ title: page.data.title, slug: page.data.slug, metaTitle: page.data.metaTitle ?? '', metaDescription: page.data.metaDescription ?? '' }); }, [page.data]);

  const lookup = useMemo(() => ({
    cats: Object.fromEntries(flattenCategories(cats.data ?? []).map((c) => [c.id, c.label])),
    sellers: Object.fromEntries((sellers.data ?? []).map((s) => [s.id, s.name])),
    widgets: Object.fromEntries((widgets.data ?? []).map((w) => [w.id, w.name])),
  }), [cats.data, sellers.data, widgets.data]);

  if (!page.data) return page.error ? <p className="text-red-600">{page.error}</p> : <Spinner />;
  const d = page.data;
  const blocks: any[] = d.blocks;
  const refresh = () => { page.reload(); preview.reload(); };
  const saveOrder = async (ids: string[]) => { if (await run(() => api(`/api/website/pages/${id}/order`, { method: 'PUT', body: { ids } }))) refresh(); };
  const move = (i: number, by: -1 | 1) => { const ids = blocks.map((b) => b.id); [ids[i], ids[i + by]] = [ids[i + by], ids[i]]; saveOrder(ids); };
  const drop = (onto: string) => {
    if (!dragId || dragId === onto) return;
    const ids = blocks.map((b) => b.id).filter((x) => x !== dragId);
    ids.splice(ids.indexOf(onto), 0, dragId);
    setDragId(null);
    saveOrder(ids);
  };
  const toggle = async (b: any) => { if (await run(() => api(`/api/website/blocks/${b.id}`, { method: 'PATCH', body: { isActive: !b.isActive } }), b.isActive ? 'Block hidden' : 'Block shown')) refresh(); };
  const remove = async (b: any) => { if (confirm('Remove this block from the page?') && (await run(() => api(`/api/website/blocks/${b.id}`, { method: 'DELETE' }), 'Block removed'))) refresh(); };
  const live = d.status === 'PUBLISHED';
  const url = d.url ?? (d.isHome ? '/' : `/pages/${d.slug}`);

  return (
    <>
      <PageHeader title={d.title} subtitle={`${d.isMain ? `Main page ${url}` : url} · ${blocks.length} block${blocks.length === 1 ? '' : 's'}`}
        actions={<div className="flex items-center gap-2"><Badge tone={live ? 'green' : 'gray'}>{live ? 'Published' : 'Draft'}</Badge>
          {live && <a className="btn-secondary" href={withBase(url)} target="_blank" rel="noreferrer">View on the shop</a>}
          {manage && !d.isMain && <button className="btn-primary" disabled={busy} onClick={async () => { if (await run(() => api(`/api/website/pages/${id}`, { method: 'PATCH', body: { status: live ? 'DRAFT' : 'PUBLISHED' } }), live ? 'Page unpublished' : 'Page published')) refresh(); }}>{live ? 'Unpublish' : 'Publish'}</button>}
        </div>} />
      <div className="grid gap-4 xl:grid-cols-[26rem_1fr]">
        <div className="space-y-4">
          <Card title="Blocks" actions={manage && <button className="btn-primary btn-sm" onClick={() => setAdding(true)}>Add block</button>}>
            {blocks.length === 0 ? <p className="p-4 text-sm text-slate-500">Nothing here yet. Add a block to start.</p> : (
              <ul className="divide-y divide-slate-100">
                {blocks.map((b, i) => (
                  <li key={b.id} draggable={manage} onDragStart={() => setDragId(b.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(b.id)} onDragEnd={() => setDragId(null)}
                    className={`flex items-center gap-2 px-3 py-2.5 ${dragId === b.id ? 'opacity-40' : ''} ${b.isActive ? '' : 'bg-slate-50'}`}>
                    {manage && <span className="cursor-grab select-none text-slate-300" title="Drag to move">⋮⋮</span>}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">{b.title || BLOCK_INFO[b.type].label}{!b.isActive && <span className="ml-2 text-xs font-normal text-amber-700">hidden</span>}</div>
                      <div className="truncate text-xs text-slate-500">{BLOCK_INFO[b.type].label} · {describe(b, lookup)}</div>
                    </div>
                    {manage && (
                      <div className="flex shrink-0 items-center gap-1 text-sm">
                        <button className="px-1 text-slate-500 disabled:opacity-30" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move up">▲</button>
                        <button className="px-1 text-slate-500 disabled:opacity-30" disabled={busy || i === blocks.length - 1} onClick={() => move(i, 1)} aria-label="Move down">▼</button>
                        <button className="btn-secondary btn-sm" onClick={() => toggle(b)}>{b.isActive ? 'Hide' : 'Show'}</button>
                        {(b.type !== 'BUILTIN' || EDITABLE_PARTS.includes(b.config?.part)) && <button className="btn-secondary btn-sm" onClick={() => setEditing(b)}>Edit</button>}
                        {b.type !== 'BUILTIN' && <button className="px-1 text-red-600" onClick={() => remove(b)} aria-label="Remove">✕</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {manage && (
            <Card title="Page details">
              <div className="space-y-3 p-4">
                <Field label="Title"><input className="input" value={settings.title} onChange={(e) => setSettings({ ...settings, title: e.target.value })} /></Field>
                {!d.isMain && <Field label="Address" hint={`/pages/${settings.slug}`}><input className="input" value={settings.slug} onChange={(e) => setSettings({ ...settings, slug: e.target.value })} /></Field>}
                <Field label="Search title (SEO)"><input className="input" maxLength={70} value={settings.metaTitle} onChange={(e) => setSettings({ ...settings, metaTitle: e.target.value })} /></Field>
                <Field label="Search description (SEO)"><textarea className="input" rows={2} maxLength={200} value={settings.metaDescription} onChange={(e) => setSettings({ ...settings, metaDescription: e.target.value })} /></Field>
                <div className="flex gap-2">
                  <button className="btn-primary" disabled={busy || settings.title.trim().length < 2} onClick={async () => { if (await run(() => api(`/api/website/pages/${id}`, { method: 'PATCH', body: { title: settings.title, ...(d.isHome ? {} : { slug: settings.slug }), metaTitle: settings.metaTitle, metaDescription: settings.metaDescription } }), 'Saved')) refresh(); }}>Save details</button>
                  {!d.isMain && <button className="btn-secondary" disabled={busy} onClick={async () => { if (confirm(`Delete "${d.title}" and all its blocks?`) && (await run(() => api(`/api/website/pages/${id}`, { method: 'DELETE' }), 'Page deleted'))) router.push('/admin/website/pages'); }}>Delete page</button>}
                </div>
              </div>
            </Card>
          )}
          <LayoutJson pageId={id} onApplied={refresh} canCode={can('website.code')} version={d.updatedAt + blocks.length} />
        </div>
        <Card title="Preview" actions={<button className="btn-secondary btn-sm" onClick={() => preview.reload()}>Refresh</button>}>
          <div className="bg-[#f1f3f5] p-4">
            {!preview.data ? <Spinner /> : preview.data.blocks.length === 0 ? <p className="text-sm text-slate-500">The page is empty.</p> : <PageView page={preview.data} preview />}
          </div>
          <p className="px-4 py-2 text-xs text-slate-500">Hidden blocks are shown faded here and are not on the shop. Product lists are worked out fresh each time the shop is opened.</p>
        </Card>
      </div>
      {adding && (
        <Modal title="Add a block" onClose={() => setAdding(false)}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {Object.entries(BLOCK_INFO).filter(([type]) => type !== 'BUILTIN').map(([type, info]) => (
              <li key={type}><button className="h-full w-full rounded border border-slate-200 p-3 text-left hover:border-brand" onClick={() => { setAdding(false); setEditing({ type, title: '', config: info.start }); }}><div className="font-medium text-slate-900">{info.label}</div><div className="text-xs text-slate-500">{info.help}</div></button></li>
            ))}
          </ul>
        </Modal>
      )}
      {editing && <EditBlock pageId={id} block={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} />}
    </>
  );
}

function EditBlock(props: { pageId: string; block: any; onClose: () => void; onDone: () => void }) {
  if (props.block.type === 'BUILTIN') return <BuiltinEditor block={props.block} onClose={props.onClose} onDone={props.onDone} />;
  return <EditPlainBlock {...props} />;
}

function EditPlainBlock({ pageId, block, onClose, onDone }: { pageId: string; block: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [title, setTitle] = useState(block.title ?? '');
  const [config, setConfig] = useState<any>(block.config);
  const save = async () => {
    const r = await run(() => block.id
      ? api(`/api/website/blocks/${block.id}`, { method: 'PATCH', body: { title, config } })
      : api(`/api/website/pages/${pageId}/blocks`, { body: { type: block.type, title: title || undefined, config } }), 'Block saved');
    if (r) onDone();
  };
  return (
    <Modal title={`${block.id ? 'Edit' : 'New'} block: ${BLOCK_INFO[block.type].label}`} onClose={onClose} wide>
      <div className="space-y-4">
        {block.type !== 'WIDGET' && <Field label="Heading above the block (optional)"><input className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>}
        <BlockFields type={block.type} config={config} onChange={setConfig} />
        <div className="flex gap-2"><button className="btn-primary" disabled={busy} onClick={save}>Save block</button><button className="btn-secondary" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}

/** The layout as JSON, for developers to read, copy to another environment or edit by hand. */
function LayoutJson({ pageId, canCode, onApplied, version }: { pageId: string; canCode: boolean; onApplied: () => void; version: unknown }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  useEffect(() => { if (open) api(`/api/website/pages/${pageId}/layout`).then((j) => setText(JSON.stringify(j.blocks, null, 2))).catch(() => {}); }, [open, pageId, version]);
  return (
    <Card title="Layout as JSON (developers)" actions={<button className="btn-secondary btn-sm" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Open'}</button>}>
      {open && (
        <div className="space-y-2 p-4">
          <textarea className="input font-mono text-xs" rows={14} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} readOnly={!canCode} />
          {canCode ? (
            <>
              <button className="btn-primary" disabled={busy} onClick={async () => {
                let blocks: any;
                try { blocks = JSON.parse(text); if (!Array.isArray(blocks)) throw new Error(); } catch { alert('This is not a valid list of blocks.'); return; }
                if (confirm('Replace every block on this page with this list?') && (await run(() => api(`/api/website/pages/${pageId}/layout`, { method: 'PUT', body: { blocks } }), 'Layout applied'))) onApplied();
              }}>Replace page layout</button>
              <p className="text-xs text-slate-500">Every block is checked before anything changes, so a mistake leaves the page as it was.</p>
            </>
          ) : <p className="text-xs text-slate-500">You can read the layout. Editing it needs the "write custom widgets" permission.</p>}
        </div>
      )}
    </Card>
  );
}
