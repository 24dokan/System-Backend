'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { DefaultCurrencyCard } from '@/components/currency';
import { Badge, Card, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { useAuth } from '@/lib/auth';

export default function Currencies() {
  const { can } = useAuth();
  const list = useLoad<any[]>(() => api('/api/currencies'));
  const [adding, setAdding] = useState(false);
  const [rate, setRate] = useState<any>(null);
  const { busy, run } = useAction();
  const manage = can('currency.manage');
  const toggle = async (c: any) => { if (await run(() => api(`/api/currencies/${c.code}`, { method: 'PATCH', body: { isActive: !c.isActive } }), c.isActive ? `${c.code} switched off` : `${c.code} switched on`)) list.reload(); };
  return (
    <>
      <PageHeader title="Currencies" subtitle="The currencies an order can be placed in. Ringgit is the base currency; every other one needs a rate to ringgit."
        actions={manage && <button className="btn-primary" onClick={() => setAdding(true)}>Add a currency</button>} />
      <div className="mb-5 rounded border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <b>How currencies work here.</b> Ringgit is the base currency: product prices are kept in ringgit and every rate says
        how many ringgit one unit is worth. A currency is only usable once it is switched on <i>and</i> has a rate — until then
        nobody can pick it. When an order is placed in another currency, each price is converted at that moment and frozen on
        the order, so later rate changes never alter an order that already exists. Payouts are made per currency: the payout
        screens show one currency at a time and never add two together. Shoppers in the shop always pay in ringgit; other
        currencies are for orders you or a vendor create.
      </div>
      <div className="mb-5"><DefaultCurrencyCard who="admin" /></div>
      <Card className="!p-0">
        {!list.data ? <Spinner /> : (
          <Table head={['Code', 'Name', 'Symbol', 'Rate to MYR', 'Rate updated', 'Status', '']}>
            {list.data.map((c) => (
              <tr key={c.code}>
                <td className="px-4 py-3 font-mono font-semibold">{c.code}{c.isBase && <> <Badge tone="blue">Base</Badge></>}</td>
                <td className="px-4 py-3">{c.name}</td><td className="px-4 py-3">{c.symbol}</td>
                <td className="px-4 py-3">{c.isBase ? '1' : c.rateToBase ?? <span className="text-amber-700">No rate yet</span>}</td>
                <td className="px-4 py-3 text-slate-500">{c.updatedAt ? new Date(c.updatedAt).toLocaleDateString('en-MY', { dateStyle: 'medium' }) : '-'}</td>
                <td className="px-4 py-3">{!c.isActive ? <Badge tone="gray">Off</Badge> : c.isBase || c.rateToBase ? <Badge tone="green">On</Badge> : <Badge tone="amber">On, but needs a rate</Badge>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  {manage && !c.isBase && <button className="btn-secondary btn-sm mr-2" onClick={() => setRate(c)}>Set rate</button>}
                  {manage && !c.isBase && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => toggle(c)}>{c.isActive ? 'Switch off' : 'Switch on'}</button>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">A currency only shows up on orders once it is on and has a rate. Orders keep the currency they were placed in; payouts are made per currency.</p>
      {adding && <AddCurrency onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
      {rate && <SetRate c={rate} onClose={() => setRate(null)} onDone={() => { setRate(null); list.reload(); }} />}
    </>
  );
}

function AddCurrency({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ code: '', name: '', symbol: '', decimals: '2', rate: '' });
  const go = async () => {
    const body = { code: f.code.trim().toUpperCase(), name: f.name.trim(), symbol: f.symbol.trim(), decimals: Number(f.decimals), rateToBase: Number(f.rate) };
    if (await run(() => api('/api/currencies', { method: 'POST', body }), `${body.code} added`)) onDone();
  };
  return (
    <Modal title="Add a currency" onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code" hint="Three letters, e.g. AUD"><input className="input" maxLength={3} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Symbol"><input className="input" maxLength={6} value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field></div>
        <Field label="Decimal places"><select className="input" value={f.decimals} onChange={(e) => setF({ ...f, decimals: e.target.value })}>{[0, 2, 3].map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Worth in MYR" hint="How many ringgit one unit is worth"><input className="input" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || f.code.length !== 3 || f.name.trim().length < 2 || !f.symbol.trim() || !(Number(f.rate) > 0)} onClick={go}>Add currency</button></div>
    </Modal>
  );
}

function SetRate({ c, onClose, onDone }: { c: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [rate, setRate] = useState(c.rateToBase ? String(c.rateToBase) : '');
  const go = async () => { if (await run(() => api(`/api/currencies/${c.code}/rate`, { method: 'PUT', body: { rateToBase: Number(rate) } }), 'Rate saved')) onDone(); };
  return (
    <Modal title={`Rate for ${c.code}`} onClose={onClose}>
      <Field label={`How many ringgit one ${c.code} is worth`}><input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <p className="mt-2 text-xs text-slate-500">Only new orders use the new rate. Old orders keep the prices they were made with.</p>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !(Number(rate) > 0)} onClick={go}>Save rate</button></div>
    </Modal>
  );
}
