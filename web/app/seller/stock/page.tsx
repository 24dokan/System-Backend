'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, PageHeader, useAction, useLoad } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { Pager, Paged, Table, qs, stockLabel, stockTone, useDebounced } from '@/components/inventory';

export const PLACES = [['PLATFORM', 'At 24Dokan'], ['OWN', 'With me'], ['BOTH', 'Both']] as const;
/** What can be sold now for one variation, from where its product keeps stock. */
export const sellNow = (r: any) => (r.stockLocation === 'OWN' ? r.ownStock : r.stockLocation === 'BOTH' ? r.available + r.ownStock : r.available);

/** The number of units the seller keeps themselves; saved when they leave the box. */
function OwnCount({ r, editable, onSaved }: { r: any; editable: boolean; onSaved: () => void }) {
  const [v, setV] = useState(String(r.ownStock));
  const { run, busy } = useAction();
  if (r.stockLocation === 'PLATFORM') return <span className="text-slate-400">–</span>;
  if (!editable) return <>{r.ownStock}</>;
  const save = () => { const n = Number(v); if (Number.isInteger(n) && n >= 0 && n !== r.ownStock) run(async () => { await api(`/api/stock/mine/sku/${r.skuId}/own`, { method: 'PATCH', body: { qty: n } }); onSaved(); }); else setV(String(r.ownStock)); };
  return <input className="input w-20 py-1" inputMode="numeric" value={v} disabled={busy} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={save} />;
}

export default function MyStock() {
  const { user } = useAuth();
  const editable = !user?.sellerPermissions || user.sellerPermissions.includes('stock.edit');
  const { run } = useAction();
  const [search, setSearch] = useState('');
  const [low, setLow] = useState(false);
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const list = useLoad<Paged<any> & { totals: any }>(() => api(`/api/stock/mine${qs({ search: ds, low, page, pageSize: 25 })}`), [ds, low, page]);
  const t = list.data?.totals;
  const setPlace = (productId: string, stockLocation: string) => run(async () => { await api(`/api/stock/mine/product/${productId}/location`, { method: 'PATCH', body: { stockLocation } }); list.reload(); });
  return (
    <>
      <PageHeader title="My stock" subtitle="Choose where each product is kept. Units at our warehouse are counted by our team. Units you keep yourself are counted by you, here." />
      {t && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[['On hand', t.onHand], ['Reserved for orders', t.reserved], ['Available to sell', t.available], ['Held for checking', t.quarantine + t.inspection]].map(([l, v]) => (
            <div key={l as string} className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-2xl font-semibold">{(v as number).toLocaleString()}</div><div className="text-sm text-slate-500">{l}</div></div>
          ))}
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <input className="input max-w-xs" placeholder="Search SKU or product" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={low} onChange={(e) => { setLow(e.target.checked); setPage(1); }} /> Low stock only</label>
      </div>
      <Card>
        <Table head={['Product / variation', 'Kept', 'SKU', 'At 24Dokan', 'Reserved', 'With me', 'Can sell now', 'Held', 'Status']} empty={list.data && !list.data.rows.length ? 'No stock yet. Send stock to our warehouse and it will show here.' : undefined}>
          {list.data?.rows.map((r) => (
            <tr key={r.skuId}>
              <td className="px-4 py-3"><div className="font-medium">{r.product}</div><div className="text-xs text-slate-500">{r.variation}</div></td>
              <td className="px-4 py-3">
                {editable ? (
                  <select className="input w-32 py-1" value={r.stockLocation} onChange={(e) => setPlace(r.productId, e.target.value)}>{PLACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                ) : PLACES.find(([k]) => k === r.stockLocation)?.[1]}
              </td>
              <td className="px-4 py-3 font-mono">{r.code}</td><td className="px-4 py-3">{r.stockLocation === 'OWN' ? <span className="text-slate-400">–</span> : r.onHand}</td><td className="px-4 py-3">{r.stockLocation === 'OWN' ? <span className="text-slate-400">–</span> : r.reserved}</td>
              <td className="px-4 py-3"><OwnCount key={`${r.skuId}-${r.ownStock}`} r={r} editable={editable} onSaved={list.reload} /></td>
              <td className="px-4 py-3 font-semibold">{sellNow(r)}</td><td className="px-4 py-3">{r.quarantine + r.inspection}</td>
              <td className="px-4 py-3"><Badge tone={stockTone(sellNow(r), r.lowStockLevel)}>{stockLabel(sellNow(r), r.lowStockLevel)}</Badge></td>
            </tr>
          ))}
        </Table>
        {list.data && <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </Card>
    </>
  );
}
