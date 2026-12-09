'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Badge, Card, PageHeader, Spinner, useLoad } from '@/components/ui';
import { Table, qs } from '@/components/inventory';
import { inCurrency, money } from '@/lib/format';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const monthsAgoStart = (n: number) => { const t = new Date(Date.now() + 8 * 3600_000); return iso(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - n, 1))); };
const today = () => iso(new Date(Date.now() + 8 * 3600_000));

/** What the marketplace itself earns: package fees from sellers, and the commission kept on shipped orders. */
export default function Income() {
  const [from, setFrom] = useState(monthsAgoStart(11));
  const [to, setTo] = useState(today());
  const r = useLoad<any>(() => api(`/api/accounting/income${qs({ from, to })}`), [from, to]);
  const d = r.data;
  const max = Math.max(1, ...(d?.months.map((m: any) => m.totalMinor) ?? [0]));

  return (
    <>
      <PageHeader title="Platform income" subtitle="What the marketplace earns, apart from what it owes sellers. Package fees are the bank transfers you confirmed; commission is kept on orders that have shipped. By Malaysian calendar month." />
      <div className="mb-4 flex flex-wrap gap-3">
        <input type="date" className="input max-w-[170px]" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className="input max-w-[170px]" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {r.error && <div className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{r.error}</div>}
      {!d ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Total income', money(d.totals.totalMinor)],
              ['Package fees', money(d.totals.packageMinor)],
              ['Commission', money(d.totals.commissionMinor)],
              ['Package payments', d.totals.packagePayments.toLocaleString()],
            ].map(([l, v]) => (
              <div key={l} className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-2xl font-semibold">{v}</div><div className="text-sm text-slate-500">{l}</div></div>
            ))}
          </div>
          {d.unconverted > 0 && (
            <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              {d.unconverted} package payment{d.unconverted === 1 ? ' is' : 's are'} left out of the totals because its currency has no exchange rate. Add the rate under <Link className="underline" href="/admin/currencies">Currencies</Link>.
            </div>
          )}
          <Card title="Income per month">
            <div className="flex h-40 items-end gap-1" role="img" aria-label="Income per month">
              {d.months.map((m: any) => (
                <div key={m.month} title={`${m.month}: ${money(m.totalMinor)} (packages ${money(m.packageMinor)}, commission ${money(m.commissionMinor)})`} className="flex h-full flex-1 flex-col justify-end">
                  <div className="bg-brand" style={{ height: `${(m.commissionMinor / max) * 100}%` }} />
                  <div className="rounded-t bg-slate-700" style={{ height: `${Math.max(m.totalMinor ? 0 : 1, (m.packageMinor / max) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-xs text-slate-400"><span>{d.months[0]?.month}</span><span>{d.months[d.months.length - 1]?.month}</span></div>
            <div className="mt-2 flex gap-4 text-xs text-slate-500"><span><span className="mr-1 inline-block h-2 w-2 bg-slate-700" />Package fees</span><span><span className="mr-1 inline-block h-2 w-2 bg-brand" />Commission</span></div>
          </Card>
          <Card title="By month">
            <Table head={['Month', 'Package fees', 'Commission', 'Total']}>
              {d.months.map((m: any) => (
                <tr key={m.month}><td className="px-4 py-3 font-medium">{m.month}</td><td className="px-4 py-3">{money(m.packageMinor)}</td><td className="px-4 py-3">{money(m.commissionMinor)}</td><td className="px-4 py-3 font-medium">{money(m.totalMinor)}</td></tr>
              ))}
            </Table>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Package fees by package">
              <Table head={['Package', 'Payments', 'Amount']} empty={!d.byPackage.length ? 'No package payments in this range.' : undefined}>
                {d.byPackage.map((p: any) => <tr key={p.package}><td className="px-4 py-3">{p.package}</td><td className="px-4 py-3">{p.payments}</td><td className="px-4 py-3">{money(p.baseMinor)}</td></tr>)}
              </Table>
            </Card>
            <Card title="Why this is separate from payouts">
              <p className="text-sm text-slate-600">
                A payout is money you owe a seller for orders they shipped. A package fee is money a seller paid you for their plan. They go in opposite directions
                and nothing is netted between them: a seller&apos;s payout is never reduced by their package fee, and a package fee never appears in a payout.
              </p>
            </Card>
          </div>
          <Card title={`Package payments${d.payments.length === 200 ? ' (latest 200)' : ''}`}>
            <Table head={['Confirmed', 'Seller', 'Package', 'Paid', 'In ringgit', 'Reference']} empty={!d.payments.length ? 'No package payments in this range.' : undefined}>
              {d.payments.map((p: any) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 whitespace-nowrap">{new Date(p.confirmedAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3"><Link className="underline" href={`/admin/sellers/${p.sellerId}`}>{p.seller}</Link></td>
                  <td className="px-4 py-3">{p.package}</td>
                  <td className="px-4 py-3">{inCurrency(p.amountMinor, p.currency)}</td>
                  <td className="px-4 py-3">{p.baseMinor === null ? <Badge tone="amber">No rate</Badge> : money(p.baseMinor)}</td>
                  <td className="px-4 py-3 text-slate-500">{p.reference ?? ''}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}
    </>
  );
}
