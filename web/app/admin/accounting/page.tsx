'use client';
import { useState } from 'react';
import { useActiveCurrencies } from '@/components/currency';
import { Lifecycle, VendorStages } from '@/components/payouts';
import { PageHeader } from '@/components/ui';

/** What is owed to sellers, seen two ways: by payout stage, or by vendor. */
export default function Payouts() {
  const [view, setView] = useState<'stage' | 'vendor'>('stage');
  const [currency, setCurrency] = useState('MYR');
  const currencies = useActiveCurrencies();
  return (
    <>
      <PageHeader title="Payouts due" subtitle="Sellers are paid 21 days after an order ships. See what is due and late, or look at one vendor at a time."
        actions={currencies.length > 1 && <select className="input w-auto" aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select>} />
      <div className="mb-4 flex gap-2">
        <button className={view === 'stage' ? 'btn-primary' : 'btn-secondary'} onClick={() => setView('stage')}>By payout stage</button>
        <button className={view === 'vendor' ? 'btn-primary' : 'btn-secondary'} onClick={() => setView('vendor')}>By vendor</button>
      </div>
      {view === 'stage' ? <Lifecycle admin currency={currency} /> : <VendorStages currency={currency} />}
    </>
  );
}
