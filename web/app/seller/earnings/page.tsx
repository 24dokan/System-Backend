'use client';
import { api } from '@/lib/api';
import { Tile, PayoutList } from '@/components/accounting';
import { Lifecycle } from '@/components/payouts';
import { useLoad } from '@/components/ui';
import { money } from '@/lib/format';

export default function Earnings() {
  const m = useLoad<any>(() => api('/api/accounting/mine'));
  const b = m.data?.balance;
  return (
    <>
      <div className="mb-1 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Waiting for a payout" value={money(b?.unsettledNetMinor ?? 0)} note={`${b?.unsettledOrders ?? 0} shipped order(s), after commission`} />
        <Tile label="Payout being made" value={money(b?.pendingNetMinor ?? 0)} />
        <Tile label="Paid so far" value={money(b?.paidNetMinor ?? 0)} note={b?.lastPaidAt ? `Last paid ${new Date(b.lastPaidAt).toLocaleDateString('en-MY', { dateStyle: 'medium' })}` : undefined} />
        <Tile label="Commission on waiting orders" value={money(b?.unsettledCommissionMinor ?? 0)} />
      </div>
      <div className="mt-5">
        <h2 className="mb-2 text-lg font-semibold text-slate-900">When you get paid</h2>
        <p className="mb-3 text-sm text-slate-600">Each shipped order is paid 21 days after it ships. Click a colour to see the orders in it.</p>
        <Lifecycle admin={false} />
      </div>
      <div className="mt-6"><PayoutList admin={false} title="Earnings & payouts" subtitle="Shipped orders are paid out by 24Dokan after commission. Shipping fees and discounts are not included." /></div>
    </>
  );
}
