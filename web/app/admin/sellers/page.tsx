'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { date } from '@/lib/format';
import { Badge, Empty, Field, Modal, PageHeader, Spinner, StatusBadge, useAction, useLoad } from '@/components/ui';
import { ListLayout, PanelField, Table, useSort } from '@/components/inventory';

export default function Sellers() {
  const { sort, toggle } = useSort();
  const [status, setStatus] = useState('');
  const { data, loading, reload } = useLoad(() => api(`/api/sellers${status ? `?status=${status}` : ''}`), [status]);
  const { busy, run } = useAction();
  const { can } = useAuth();
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<any | null>(null);
  const [search, setSearch] = useState('');
  const [declining, setDeclining] = useState<any | null>(null);
  const approve = async (id: string) => { if (await run(() => api(`/api/sellers/${id}/approve`, { method: 'POST' }), 'Seller approved')) reload(); };
  const [field, dir] = sort.split(':');
  const key = (s: any) => (field === 'name' ? s.name.toLowerCase() : field === 'status' ? s.status : field === 'profile' ? (s.profile?.completedAt ? 1 : 0) : s.createdAt);
  const shown = (data ?? []).filter((s: any) => !search.trim() || `${s.name} ${s.slug}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a: any, b: any) => (field ? (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (dir === 'asc' ? 1 : -1) : 0));
  return (
    <>
      <PageHeader title="Sellers" subtitle="A brand and a seller are the same thing" actions={can('sellers.create') ? <button className="btn-primary" onClick={() => setAdding(true)}>Add vendor</button> : undefined} />
      <ListLayout onReset={() => { setSearch(''); setStatus(''); }} panel={<>
        <PanelField label="Seller name"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} /></PanelField>
        <PanelField label="Status"><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="SUSPENDED">Suspended</option></select></PanelField>
      </>}>
        <div className="-mx-5 -mb-5">
        {loading || !data ? <Spinner /> : !shown.length ? <Empty>No sellers.</Empty> : (
          <Table sort={sort} onSort={toggle} head={[{ label: 'Brand', sort: 'name' }, { label: 'Status', sort: 'status' }, { label: 'Profile', sort: 'profile' }, { label: 'Registered', sort: 'created' }, '']}>
              {shown.map((s: any) => (
                <tr key={s.id}>
                  <td className="px-4 py-3"><div className="font-medium">{s.name}</div><div className="text-xs text-slate-400">{s.slug}</div></td>
                  <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                  <td className="px-4 py-3">{s.profile?.completedAt ? <Badge tone="green">Complete</Badge> : <Badge>{s.status === 'APPROVED' ? 'Incomplete' : 'Not started'}</Badge>}</td>
                  <td className="px-4 py-3 text-slate-500">{date(s.createdAt)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link className="btn-secondary btn-sm mr-2" href={`/admin/sellers/${s.id}`}>Profile</Link>
                    {can('sellers.create') && <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={async () => { if (!confirm(`Make a new temporary password for ${s.name}? Their current password stops working.`)) return; const r = await run(() => api<any>(`/api/sellers/${s.id}/new-password`, { method: 'POST' })); if (r) setFresh({ name: s.name, ...r, approved: s.status === 'APPROVED' }); }}>New password</button>}
                    {s.status !== 'APPROVED' && <button className="btn-primary btn-sm mr-2" disabled={busy} onClick={() => approve(s.id)}>Approve</button>}
                    {s.status !== 'SUSPENDED' && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => setDeclining(s)}>{s.status === 'PENDING' ? 'Decline' : 'Suspend'}</button>}
                  </td>
                </tr>
              ))}
          </Table>
        )}
      </div>
      </ListLayout>
      {fresh && <Handover made={fresh} title="New password" onClose={() => setFresh(null)} />}
      {adding && <AddVendor onClose={() => { setAdding(false); reload(); }} />}
      {declining && <Decline seller={declining} onClose={() => setDeclining(null)} onDone={() => { setDeclining(null); reload(); }} />}
    </>
  );
}

function Decline({ seller, onClose, onDone }: { seller: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reason, setReason] = useState('');
  const word = seller.status === 'PENDING' ? 'Decline' : 'Suspend';
  return (
    <Modal title={`${word} ${seller.name}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Reason (shown to the seller)" hint="Say what they need to change so they can fix it."><textarea className="input min-h-[90px]" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        <div className="flex gap-2"><button className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={async () => { if (await run(() => api(`/api/sellers/${seller.id}/suspend`, { method: 'POST', body: { reason } }), `${word === 'Decline' ? 'Declined' : 'Suspended'}`)) onDone(); }}>{word}</button><button className="btn-secondary" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}

/**
 * Opens a vendor account without the shopper sign-up. The server makes the password, and it is shown here once,
 * so the administrator can hand it over; it cannot be read again afterwards.
 */
function AddVendor({ onClose }: { onClose: () => void }) {
  const { busy, run } = useAction();
  const [v, setV] = useState({ brandName: '', ownerName: '', email: '', phone: '' });
  const [approve, setApprove] = useState(true);
  const [made, setMade] = useState<{ name: string; email: string; temporaryPassword: string; approved: boolean } | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const ready = v.brandName.trim().length >= 2 && v.ownerName.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim());

  if (made) return <Handover made={made} title="Vendor account created" onClose={onClose} />;
  return (
    <Modal title="Add a vendor" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Opens a seller account for a vendor directly. They do not need a shopper account, and their email counts as confirmed. We make a temporary password for you to hand over.</p>
        <Field label="Store name *"><input className="input" value={v.brandName} onChange={set('brandName')} autoFocus /></Field>
        <Field label="Owner's full name *"><input className="input" value={v.ownerName} onChange={set('ownerName')} /></Field>
        <Field label="Email *" hint="They sign in with this"><input className="input" type="email" value={v.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="input" value={v.phone} onChange={set('phone')} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} /> Approve the account now</label>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !ready} onClick={async () => {
            const r = await run(() => api<any>('/api/sellers', { body: { brandName: v.brandName.trim(), ownerName: v.ownerName.trim(), email: v.email.trim(), ...(v.phone.trim() ? { phone: v.phone.trim() } : {}), approve } }));
            if (r) setMade(r);
          }}>{busy ? 'Creating…' : 'Create vendor'}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Shows a temporary password once, with a copy button. Used after creating a vendor and after resetting one. */
function Handover({ made, title, onClose }: { made: { name: string; email: string; temporaryPassword: string; approved?: boolean }; title: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p><b>{made.name}</b> can sign in at the seller login with:</p>
        <div className="rounded border border-slate-200 bg-slate-50 p-3">
          <div>Email: <b>{made.email}</b></div>
          <div className="mt-1 flex items-center gap-2">Temporary password: <code className="rounded bg-white px-2 py-1 font-mono text-base font-semibold">{made.temporaryPassword}</code>
            <button className="btn-secondary btn-sm" onClick={() => { navigator.clipboard?.writeText(made.temporaryPassword).then(() => setCopied(true)).catch(() => {}); }}>{copied ? 'Copied' : 'Copy'}</button></div>
        </div>
        <p className="rounded bg-amber-50 p-3 text-amber-900">This password is shown <b>only now</b>. Give it to the vendor through a private channel, and ask them to change it under <b>Your sign-in</b> after their first login. If it is lost, use <b>New password</b> on the sellers list to make another.</p>
        {made.approved !== undefined && <p className="text-slate-600">{made.approved ? 'The account is approved, so they can start straight away.' : 'The account is waiting in the pending list until you approve it.'} Their email counts as confirmed.</p>}
        <div className="flex justify-end"><button className="btn-primary" onClick={onClose}>Done</button></div>
      </div>
    </Modal>
  );
}
