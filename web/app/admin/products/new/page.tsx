'use client';
/** Adds a product for a seller from the back office. The draft belongs to the seller; the next screen is the full editor. */
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { flattenCategories } from '@/lib/format';
import { Card, Field, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';

export default function NewAdminProduct() {
  const router = useRouter();
  const { busy, run } = useAction();
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'));
  const tree = useLoad<any>(() => api('/api/categories'));
  const [sellerId, setSellerId] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>({});
  if (!tree.data || !sellers.data) return <Spinner />;
  const cats = flattenCategories(tree.data);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!sellerId) found.sellerId = 'Choose which seller this product belongs to.';
    if (name.trim().length < 2) found.name = 'Give the product a name of at least 2 characters.';
    if (!categoryId) found.categoryId = 'Choose a category.';
    setProblems(found);
    if (Object.keys(found).length) return;
    const p = await run(() => api<any>('/api/products', { as: sellerId, body: { name: name.trim(), categoryId, description: description.trim() || undefined } }));
    if (p) router.push(`/admin/products/${p.id}`);
  };
  return (
    <>
      <PageHeader title="Add a product for a seller" subtitle="The product is created on the seller's account as a draft. You add photos, options and prices on the next screen." />
      <Card className="max-w-2xl">
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Seller" error={problems.sellerId} hint="Only approved sellers can hold products.">
            <select className={`input ${problems.sellerId ? 'input-bad' : ''}`} value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
              <option value="">Choose a seller…</option>
              {sellers.data.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Product name" error={problems.name}>
            <input className={`input ${problems.name ? 'input-bad' : ''}`} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Category" error={problems.categoryId}>
            <select className={`input ${problems.categoryId ? 'input-bad' : ''}`} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Select a category…</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Description"><textarea className="input min-h-28" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create draft'}</button>
        </form>
      </Card>
    </>
  );
}
