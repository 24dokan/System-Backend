'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { date } from '@/lib/format';

export default function Newsletters() {
  const { can } = useAuth();
  const manage = can('marketing.manage');
  const list = useLoad<any[]>(() => api('/api/newsletters'));
  const groups = useLoad<any[]>(() => api('/api/customer-groups'));
  const { busy, run } = useAction();
  const [edit, setEdit] = useState<any>(null);
  const queue = async (n: any) => {
    const a = await run(() => api<any>(`/api/newsletters/${n.id}/audience`));
    if (!a) return;
    if (!confirm(`Queue "${n.subject}" for ${a.recipients} subscriber(s)? The audience is fixed now and it can no longer be edited.`)) return;
    if (await run(() => api(`/api/newsletters/${n.id}/queue`, { method: 'POST' }), 'Newsletter queued')) list.reload();
  };
  const del = async (n: any) => { if (confirm(`Delete the draft "${n.subject}"?`) && (await run(() => api(`/api/newsletters/${n.id}`, { method: 'DELETE' }), 'Draft deleted'))) list.reload(); };
  return (
    <>
      <PageHeader title="Newsletters" subtitle="Write an email, choose who gets it, then queue it. Delivery starts once the email service is connected." actions={manage ? <button className="btn-primary" onClick={() => setEdit({})}>New newsletter</button> : undefined} />
      <Card>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        <Table head={['Subject', 'Audience', 'Status', 'Recipients', 'Date', '']} empty={list.data && !list.data.length ? 'No newsletters yet.' : undefined}>
          {list.data?.map((n) => (
            <tr key={n.id}>
              <td className="px-4 py-3"><div className="font-medium">{n.subject}</div><div className="text-xs text-slate-500">{n.preview}…</div></td>
              <td className="px-4 py-3">{n.groupName ?? 'All subscribers'}</td>
              <td className="px-4 py-3">{n.status === 'QUEUED' ? <Badge tone="blue">Queued</Badge> : <Badge tone="gray">Draft</Badge>}</td>
              <td className="px-4 py-3">{n.status === 'QUEUED' ? n.recipientCount : '-'}</td>
              <td className="px-4 py-3">{date(n.queuedAt ?? n.updatedAt)}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">{manage && n.status === 'DRAFT' && <>
                <button className="btn-secondary btn-sm mr-2" onClick={() => setEdit(n)}>Edit</button>
                <button className="btn-primary btn-sm mr-2" disabled={busy} onClick={() => queue(n)}>Queue</button>
                <button className="btn-secondary btn-sm" disabled={busy} onClick={() => del(n)}>Delete</button></>}
                {n.status === 'QUEUED' && <button className="btn-secondary btn-sm" onClick={() => setEdit({ ...n, readOnly: true })}>View</button>}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit && <Compose n={edit} groups={groups.data ?? []} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function Compose({ n, groups, onClose, onDone }: { n: any; groups: any[]; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const full = useLoad<any>(() => (n.id ? api(`/api/newsletters/${n.id}`) : Promise.resolve({ subject: '', body: '', groupId: null })), [n.id]);
  const [f, setF] = useState<any>(null);
  useEffect(() => { if (full.data) setF({ subject: full.data.subject, body: full.data.body, groupId: full.data.groupId ?? '' }); }, [full.data]);
  const go = async () => {
    const body = { subject: f.subject.trim(), body: f.body, groupId: f.groupId || null };
    if (await run(() => (n.id ? api(`/api/newsletters/${n.id}`, { method: 'PATCH', body }) : api('/api/newsletters', { method: 'POST', body })), 'Draft saved')) onDone();
  };
  return (
    <Modal title={n.readOnly ? n.subject : n.id ? 'Edit draft' : 'New newsletter'} onClose={onClose} wide>
      {!f ? <p className="text-sm text-slate-500">Loading…</p> : <div className="space-y-3">
        <Field label="Subject"><input className="input" disabled={n.readOnly} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label="Send to"><select className="input" disabled={n.readOnly} value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })}><option value="">All subscribers</option>{groups.map((g) => <option key={g.id} value={g.id}>Group: {g.name}</option>)}</select></Field>
        <Field label="Message"><textarea className="input font-sans" rows={10} disabled={n.readOnly} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        {n.readOnly && <p className="text-sm text-slate-500">Queued {date(n.queuedAt)} for {n.recipientCount} subscriber(s).</p>}
      </div>}
      {!n.readOnly && <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f || f.subject.trim().length < 3 || f.body.trim().length < 3} onClick={go}>Save draft</button></div>}
    </Modal>
  );
}
