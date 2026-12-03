'use client';
import { useState } from 'react';
import { Field, useAction } from '@/components/ui';
import { storeApi } from '@/lib/store';

export const EMPTY_ADDRESS = { id: '', recipient: '', phone: '', line1: '', line2: '', city: '', state: '', postcode: '', isDefault: false };
export const STATES = ['Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Penang', 'Perak', 'Perlis', 'Sabah', 'Sarawak', 'Selangor', 'Terengganu', 'Kuala Lumpur', 'Labuan', 'Putrajaya'];

/** Adds an address, or edits one when `initial.id` is set. */
export function AddressForm({ initial, onSaved, onCancel }: { initial: typeof EMPTY_ADDRESS; onSaved: (a: any) => void | Promise<void>; onCancel?: () => void }) {
  const [v, setV] = useState(initial);
  const { busy, run } = useAction();
  const set = (k: keyof typeof EMPTY_ADDRESS) => (e: any) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    const body = { recipient: v.recipient, phone: v.phone, line1: v.line1, line2: v.line2 || undefined, city: v.city, state: v.state, postcode: v.postcode, isDefault: v.isDefault };
    const a = await run(() => storeApi<any>(v.id ? `addresses/${v.id}` : 'addresses', { method: v.id ? 'PUT' : 'POST', body }));
    if (a) await onSaved(a);
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Recipient name"><input className="input" value={v.recipient} onChange={set('recipient')} autoComplete="name" /></Field>
      <Field label="Phone"><input className="input" value={v.phone} onChange={set('phone')} autoComplete="tel" /></Field>
      <div className="sm:col-span-2"><Field label="Address"><input className="input" value={v.line1} onChange={set('line1')} autoComplete="address-line1" /></Field></div>
      <div className="sm:col-span-2"><Field label="Apartment, unit (optional)"><input className="input" value={v.line2 ?? ''} onChange={set('line2')} autoComplete="address-line2" /></Field></div>
      <Field label="City"><input className="input" value={v.city} onChange={set('city')} autoComplete="address-level2" /></Field>
      <Field label="State"><select className="input" value={v.state} onChange={set('state')}><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Postcode (5 digits)"><input className="input" inputMode="numeric" maxLength={5} value={v.postcode} onChange={set('postcode')} autoComplete="postal-code" /></Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={v.isDefault} onChange={(e) => setV({ ...v, isDefault: e.target.checked })} /> Use as my main address</label>
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={busy} onClick={save}>Save address</button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}
