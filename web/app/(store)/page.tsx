'use client';
import { PageView } from '@/components/blocks';
import { Spinner, useLoad } from '@/components/ui';
import { storeApi } from '@/lib/store';

export default function Home() {
  const h = useLoad<any>(() => storeApi('pages/home'), []);
  if (h.loading && !h.data) return <Spinner />;
  if (!h.data) return <p className="text-slate-500">{h.error || 'The shop could not be loaded.'}</p>;
  if (!h.data.blocks.length) return <p className="mt-10 text-center text-slate-500">This page has nothing on it yet.</p>;
  return <PageView page={h.data} />;
}
