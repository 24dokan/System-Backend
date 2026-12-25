'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { date } from '@/lib/format';
import { useAuth } from '@/lib/auth';

export default function Pages() {
  const { can } = useAuth();
  const list = useLoad<any[]>(() => api('/api/website/pages'), []);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Website pages" subtitle="The home page and any other page of the shop. Each page is a stack of blocks you can reorder."
        actions={can('website.manage') && <button className="btn-primary" onClick={() => setAdding(true)}>Add page</button>} />
      {!list.data ? <Spinner /> : (
        <Card>
          <Table head={['Page', 'Address', 'Blocks', 'Status', 'Changed', '']}>
            {list.data.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-medium"><Link href={`/admin/website/pages/${p.id}`}>{p.title}</Link>{p.isMain && <span className="ml-2 text-xs text-slate-400">Main page</span>}</td>
                <td className="px-4 py-3 font-mono text-slate-500">{p.url ?? (p.isHome ? '/' : `/pages/${p.slug}`)}</td>
                <td className="px-4 py-3">{p.blockCount}</td>
                <td className="px-4 py-3"><Badge tone={p.status === 'PUBLISHED' ? 'green' : 'gray'}>{p.status === 'PUBLISHED' ? 'Published' : 'Draft'}</Badge></td>
                <td className="px-4 py-3 text-slate-500">{date(p.updatedAt)}</td>
                <td className="px-4 py-3 text-right"><Link className="btn-secondary btn-sm" href={`/admin/website/pages/${p.id}`}>Edit layout</Link></td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {adding && <AddPage onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
    </>
  );
}

function AddPage({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  return (
    <Modal title="Add a page" onClose={onClose}>
      <div className="space-y-4">
        <Field label="Page title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
        <Field label="Address (optional)" hint={`Shown as /pages/${slug || 'your-address'}. Leave empty to build it from the title.`}><input className="input" value={slug} onChange={(e) => setSlug(e.target.value)} /></Field>
        <div className="flex gap-2">
          <button className="btn-primary" disabled={busy || title.trim().length < 2} onClick={async () => { if (await run(() => api('/api/website/pages', { body: { title, slug: slug || undefined } }), 'Page created')) onDone(); }}>Create page</button>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
        </div>
        <p className="text-sm text-slate-500">New pages start as a draft. Publish when you are happy with the layout.</p>
      </div>
    </Modal>
  );
}
