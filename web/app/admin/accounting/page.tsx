'use client';
import { useState } from 'react';
import { Lifecycle, VendorStages } from '@/components/payouts';
import { PageHeader } from '@/components/ui';

/** What is owed to sellers, seen two ways: by lifecycle stage, or by vendor. */
export default function Payouts() {
  const [view, setView] = useState<'stage' | 'vendor'>('stage');
  return (
    <>
      <PageHeader title="Payouts due" subtitle="Sellers are paid 21 days after an order ships. See what is due and late, or look at one vendor at a time." />
      <div className="mb-4 flex gap-2">
        <button className={view === 'stage' ? 'btn-primary' : 'btn-secondary'} onClick={() => setView('stage')}>By lifecycle</button>
        <button className={view === 'vendor' ? 'btn-primary' : 'btn-secondary'} onClick={() => setView('vendor')}>By vendor</button>
      </div>
      {view === 'stage' ? <Lifecycle admin /> : <VendorStages />}
    </>
  );
}
