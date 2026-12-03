'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { PageView } from '@/components/blocks';
import { Spinner, useLoad } from '@/components/ui';
import { storeApi } from '@/lib/store';

export default function CustomPage() {
  const { slug } = useParams<{ slug: string }>();
  const p = useLoad<any>(() => storeApi(`pages/${encodeURIComponent(slug)}`), [slug]);
  useEffect(() => {
    if (!p.data) return;
    document.title = p.data.metaTitle || `${p.data.title} - 24Dokan`;
    let m = document.querySelector('meta[name="description"]');
    if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'description'); document.head.appendChild(m); }
    m.setAttribute('content', p.data.metaDescription || '');
  }, [p.data]);
  if (p.loading && !p.data) return <Spinner />;
  if (!p.data) return <div className="py-16 text-center text-slate-500"><p>{p.error || 'Page not found.'}</p><Link href="/" className="btn-secondary mt-4">Back to the shop</Link></div>;
  return <PageView page={p.data} />;
}
