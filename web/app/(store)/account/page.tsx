'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Field, Spinner, useAction } from '@/components/ui';
import { AddressForm, EMPTY_ADDRESS } from '@/components/account';
import { NeedLogin } from '@/components/store';
import { storeApi, useCustomer } from '@/lib/store';

export default function Account() {
  const { user, loading, reload, logout } = useCustomer();
  const { busy, run } = useAction();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [optIn, setOptIn] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [pw, setPw] = useState({ current: '', password: '' });
  const [pwNote, setPwNote] = useState('');
  useEffect(() => { if (user) { setName(user.name); setPhone(user.phone ?? ''); setOptIn(user.marketingOptIn); } }, [user?.id]);
  if (loading) return <Spinner />;
  if (!user) return <NeedLogin next="/account" />;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold text-slate-900">My account</h1><div className="flex gap-2"><Link href="/account/orders" className="btn-secondary">My orders</Link><button className="btn-primary" onClick={logout}>Log out</button></div></div>
      {user.emailVerified === false && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <span>Please confirm your email address. We sent a link to <b>{user.email}</b>. Check your spam folder if you cannot find it.</span>
          <button className="btn-secondary btn-sm" disabled={busy} onClick={() => run(() => storeApi('auth/resend-verification', { method: 'POST', body: {} }).then((r: any) => { if (r?.sent === false && r?.status === 'LOGGED') throw new Error('Email is not switched on yet. Please try again later.'); return true; }), 'A new link has been sent')}>Send the link again</button>
        </section>
      )}
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Details</h2>
        <div className="text-sm text-slate-500">{user.email}{user.emailVerified && <span className="ml-2 text-xs text-green-700">✓ confirmed</span>}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Phone"><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} /> Send me news and offers by email</label>
        <button className="btn-primary" disabled={busy || name.trim().length < 2} onClick={async () => { if (await run(() => storeApi('me', { method: 'PATCH', body: { name, phone, marketingOptIn: optIn } }), 'Saved')) reload(); }}>Save</button>
      </section>
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">Addresses</h2>{!editing && user.addresses.length < 10 && <button className="btn-secondary btn-sm" onClick={() => setEditing({ ...EMPTY_ADDRESS, recipient: user.name, phone: user.phone ?? '', isDefault: user.addresses.length === 0 })}>Add address</button>}</div>
        {editing ? <AddressForm initial={editing} onCancel={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} /> : user.addresses.length === 0 ? <p className="text-sm text-slate-500">No saved addresses yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {user.addresses.map((a: any) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div><b>{a.recipient}</b> · {a.phone}{a.isDefault && <span className="ml-2 rounded bg-brand-soft px-1.5 py-0.5 text-xs text-brand">Main</span>}<br />{[a.line1, a.line2].filter(Boolean).join(', ')}, {a.postcode} {a.city}, {a.state}</div>
                <div className="flex shrink-0 gap-2"><button className="btn-secondary btn-sm" onClick={() => setEditing({ ...a, line2: a.line2 ?? '' })}>Edit</button><button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { if (confirm('Delete this address?') && (await run(() => storeApi(`addresses/${a.id}`, { method: 'DELETE' }).then(() => true)))) reload(); }}>Delete</button></div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Change password</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="New password (10+ characters)"><input className="input" type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></Field>
        </div>
        {pwNote && <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{pwNote}</div>}
        <button className="btn-secondary" disabled={busy || !pw.current || pw.password.length < 10} onClick={async () => { const r: any = await run(() => storeApi('me/password', { body: pw })); if (r) { setPw({ current: '', password: '' }); setPwNote(r.pending ? `We sent a link to ${r.email}. Your new password takes effect when you open it (within an hour). Until then your old password still works.` : 'Your password has been changed.'); } }}>Change password</button>
      </section>
    </div>
  );
}
