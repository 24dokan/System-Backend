'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, Spinner, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { date } from '@/lib/format';

/** The logins that belong to one seller. `admin` is a read-only view for back-office staff. */
export function TeamView({ admin, sellerId }: { admin?: boolean; sellerId?: string }) {
  const t = useLoad<any>(() => api(admin ? `/api/sellers/${sellerId}/team` : '/api/team'), [admin, sellerId]);
  const { busy, run } = useAction();
  const [add, setAdd] = useState(false);
  const [reset, setReset] = useState<any>(null);
  if (t.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{t.error}</div>;
  if (!t.data) return <Spinner />;
  const d = t.data;
  const canManage = !admin && d.canManage;
  const toggle = async (m: any) => {
    if (m.isActive && !confirm(`Switch off ${m.name || m.email}? They can no longer sign in. This may take up to 15 minutes to take effect on a device that is already signed in.`)) return;
    if (await run(() => api(`/api/team/${m.id}`, { method: 'PATCH', body: { isActive: !m.isActive } }), m.isActive ? 'Login switched off' : 'Login switched on')) t.reload();
  };
  return (
    <>
      <Card title={`Team logins (${d.members.length} of ${d.max})`} actions={canManage ? <button className="btn-primary btn-sm" disabled={d.members.length >= d.max} onClick={() => setAdd(true)}>Add login</button> : undefined}>
        {!admin && !d.canManage && <p className="mb-3 rounded bg-slate-50 p-3 text-sm text-slate-600">Only the account owner can add or change logins. Everyone here can see and work on the same store.</p>}
        <Table head={['Name', 'Email', 'Added', 'Status', '']}>
          {d.members.map((m: any) => (
            <tr key={m.id}>
              <td className="px-4 py-3 font-medium">{m.name || '-'} {m.isOwner && <Badge tone="blue">Owner</Badge>} {m.isYou && <Badge tone="gray">You</Badge>}</td>
              <td className="px-4 py-3">{m.email}</td><td className="px-4 py-3">{date(m.createdAt)}</td>
              <td className="px-4 py-3">{m.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Switched off</Badge>}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {canManage && !m.isOwner && <>
                  <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => setReset(m)}>Reset password</button>
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => toggle(m)}>{m.isActive ? 'Switch off' : 'Switch on'}</button>
                </>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {add && <AddModal onClose={() => setAdd(false)} onDone={() => { setAdd(false); t.reload(); }} />}
      {reset && <ResetModal m={reset} onClose={() => setReset(null)} />}
    </>
  );
}

function AddModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const ok = f.name.trim() && /\S+@\S+\.\S+/.test(f.email) && f.password.length >= 10;
  const go = async () => { if (await run(() => api('/api/team', { method: 'POST', body: { name: f.name.trim(), email: f.email.trim(), password: f.password } }), 'Login added')) onDone(); };
  return (
    <Modal title="Add a login" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 10 characters. Tell them to keep it safe."><input type="text" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !ok} onClick={go}>Add login</button></div>
    </Modal>
  );
}
function ResetModal({ m, onClose }: { m: any; onClose: () => void }) {
  const { busy, run } = useAction();
  const [password, setPw] = useState('');
  const go = async () => { if (await run(() => api(`/api/team/${m.id}/password`, { method: 'POST', body: { password } }), 'Password changed')) onClose(); };
  return (
    <Modal title={`New password for ${m.name || m.email}`} onClose={onClose}>
      <Field label="New password" hint="At least 10 characters."><input className="input" value={password} onChange={(e) => setPw(e.target.value)} /></Field>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || password.length < 10} onClick={go}>Change password</button></div>
    </Modal>
  );
}
