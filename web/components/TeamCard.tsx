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
  const [edit, setEdit] = useState<any>(null);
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
        <Table head={['Name', 'Email', 'Can do', 'Status', '']}>
          {d.members.map((m: any) => (
            <tr key={m.id}>
              <td className="px-4 py-3 font-medium">{m.name || '-'} {m.isOwner && <Badge tone="blue">Owner</Badge>} {m.isYou && <Badge tone="gray">You</Badge>}</td>
              <td className="px-4 py-3">{m.email}<div className="text-xs text-slate-400">Added {date(m.createdAt)}</div></td><td className="px-4 py-3 text-xs text-slate-600">{summary(m, d)}</td>
              <td className="px-4 py-3">{m.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Switched off</Badge>}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {canManage && !m.isOwner && <>
                  <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => setEdit(m)}>Permissions</button>
                  <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => setReset(m)}>Reset password</button>
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => toggle(m)}>{m.isActive ? 'Switch off' : 'Switch on'}</button>
                </>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {add && <AddModal d={d} onClose={() => setAdd(false)} onDone={() => { setAdd(false); t.reload(); }} />}
      {edit && <PermissionsModal m={edit} d={d} onClose={() => setEdit(null)} onDone={() => { setEdit(null); t.reload(); }} />}
      {reset && <ResetModal m={reset} onClose={() => setReset(null)} />}
    </>
  );
}

function AddModal({ d, onClose, onDone }: { d: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [perms, setPerms] = useState<string[]>(d.presets?.find((p: any) => p.id === 'VIEW')?.keys ?? []);
  const ok = f.name.trim() && /\S+@\S+\.\S+/.test(f.email) && f.password.length >= 10;
  const go = async () => { if (await run(() => api('/api/team', { method: 'POST', body: { name: f.name.trim(), email: f.email.trim(), password: f.password, permissions: perms } }), 'Login added')) onDone(); };
  return (
    <Modal title="Add a login" onClose={onClose} wide>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 10 characters. Tell them to keep it safe."><input type="text" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <PermissionPicker d={d} value={perms} onChange={setPerms} />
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

/** One line for the table: the preset it matches, or how many things are ticked. */
function summary(m: any, d: any) {
  if (m.isOwner) return 'Everything';
  const held: string[] = m.sellerPermissions ?? [];
  const preset = (d.presets ?? []).find((p: any) => p.keys.length === held.length && p.keys.every((k: string) => held.includes(k)));
  if (preset) return preset.label;
  return held.length ? `${held.length} of ${d.catalogue?.length ?? held.length} things` : 'Nothing yet';
}

/** Tick boxes grouped by area, with one-click presets above. Ticking "change" also ticks "see". */
function PermissionPicker({ d, value, onChange }: { d: any; value: string[]; onChange: (v: string[]) => void }) {
  const groups: Record<string, any[]> = {};
  for (const p of d.catalogue ?? []) (groups[p.group] ??= []).push(p);
  const toggle = (key: string) => {
    const on = value.includes(key);
    let next = on ? value.filter((k) => k !== key) : [...value, key];
    if (!on && key.endsWith('.edit')) { const v = key.replace('.edit', '.view'); if (!next.includes(v)) next.push(v); }
    if (on && key.endsWith('.view')) next = next.filter((k) => k !== key.replace('.view', '.edit'));
    onChange(next);
  };
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-sm font-medium text-slate-700">What this login can do</div>
        <div className="flex flex-wrap gap-2">
          {(d.presets ?? []).map((p: any) => <button key={p.id} type="button" title={p.help} className="btn-secondary btn-sm" onClick={() => onChange([...p.keys])}>{p.label}</button>)}
          <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([])}>Nothing</button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(groups).map(([g, items]) => (
          <div key={g} className="rounded-md border border-slate-200 p-3">
            <div className="mb-1 text-sm font-semibold text-slate-800">{g}</div>
            {items.map((p) => <label key={p.key} className="flex items-start gap-2 py-0.5 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={value.includes(p.key)} onChange={() => toggle(p.key)} /><span>{p.label}</span></label>)}
          </div>
        ))}
      </div>
    </div>
  );
}

function PermissionsModal({ m, d, onClose, onDone }: { m: any; d: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [perms, setPerms] = useState<string[]>(m.sellerPermissions ?? []);
  return (
    <Modal title={`What ${m.name || m.email} can do`} onClose={onClose} wide>
      <PermissionPicker d={d} value={perms} onChange={setPerms} />
      <p className="mt-3 text-xs text-slate-500">Changes work straight away. Only the owner can manage the team, and the owner can always do everything.</p>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={async () => { if (await run(() => api(`/api/team/${m.id}`, { method: 'PATCH', body: { permissions: perms } }), 'Permissions saved')) onDone(); }}>Save</button></div>
    </Modal>
  );
}
