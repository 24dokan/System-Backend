'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { setActing } from '@/lib/acting';
import { Field, Modal } from '@/components/ui';

/** Starts "working as" a seller in this tab, then opens the given page of the seller portal. */
export function startWorkingAs(router: ReturnType<typeof useRouter>, seller: { id: string; name: string }, next = '/seller') {
  setActing({ id: seller.id, name: seller.name });
  router.push(next);
}

/** Pick a seller, then go to a seller screen as them. */
export function WorkAsPicker({ title, next, sellers, onClose }: { title: string; next: string; sellers: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const [id, setId] = useState('');
  const seller = sellers.find((s) => s.id === id);
  return (
    <Modal title={title} onClose={onClose}>
      <Field label="Seller" hint="You will work inside this seller's account. Whatever you do is done for them and recorded under your name.">
        <select className="input" value={id} onChange={(e) => setId(e.target.value)}><option value="">Choose a seller</option>{sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </Field>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!seller} onClick={() => seller && startWorkingAs(router, seller, next)}>Continue</button></div>
    </Modal>
  );
}
