'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Spinner, useLoad } from '@/components/ui';
import { orderNo } from '@/components/orders';
import { date } from '@/lib/format';

export default function PrintSlips() {
  const [ids, setIds] = useState<string | null>(null);
  useEffect(() => setIds(new URLSearchParams(window.location.search).get('ids') ?? ''), []);
  const list = useLoad<any>(() => (ids ? api(`/api/shipments?ids=${encodeURIComponent(ids)}&pageSize=100`) : Promise.resolve(null)), [ids]);
  if (ids === null || list.loading) return <Spinner />;
  if (list.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>;
  const rows: any[] = list.data?.rows ?? [];
  if (!rows.length) return <div className="p-8 text-center text-slate-500">No parcels selected. Go back to Shipments and tick some.</div>;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <span className="text-sm text-slate-600">{rows.length} packing slip(s)</span>
        <button className="btn-primary" onClick={() => window.print()}>Print</button>
      </div>
      {rows.map((o) => (
        <section key={o.id} className="mb-6 break-after-page border border-slate-400 bg-white p-6 text-sm print:mb-0 print:border-0">
          <div className="flex items-start justify-between border-b border-slate-300 pb-3">
            <div><div className="text-lg font-semibold">Packing slip {orderNo(o.number)}</div><div className="text-slate-600">{o.seller} · {o.warehouse}</div></div>
            <div className="text-right text-slate-600"><div>{date(o.placedAt)}</div>{o.externalRef && <div>Ref {o.externalRef}</div>}</div>
          </div>
          <div className="grid grid-cols-2 gap-4 py-3">
            <div><div className="text-xs uppercase text-slate-500">Ship to</div><div className="font-medium">{o.customerName}</div><div className="whitespace-pre-line">{o.address}</div>{o.customerPhone && <div>{o.customerPhone}</div>}</div>
            <div><div className="text-xs uppercase text-slate-500">Courier</div><div>{o.courier || '-'}</div><div className="font-mono">{o.trackingNo || ''}</div></div>
          </div>
          <table className="w-full border-t border-slate-300 text-left">
            <thead><tr className="border-b border-slate-300"><th className="py-2">SKU</th><th>Item</th><th className="text-right">Qty</th></tr></thead>
            <tbody>{o.items.map((i: any) => <tr key={i.skuCode} className="border-b border-slate-200"><td className="py-2 font-mono">{i.skuCode}</td><td>{i.productName}<div className="text-xs text-slate-500">{i.variationLabel}</div></td><td className="text-right font-semibold">{i.qty}</td></tr>)}</tbody>
          </table>
          {o.note && <div className="mt-3 text-slate-600">Note: {o.note}</div>}
        </section>
      ))}
    </div>
  );
}
