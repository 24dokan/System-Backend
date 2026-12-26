'use client';
import { ReactNode, useEffect } from 'react';
import { PageView } from '@/components/blocks';
import { Spinner, useLoad } from '@/components/ui';
import { storeApi } from '@/lib/store';

/**
 * A main page of the shop whose layout is kept under Website > Pages. `parts` are the built-in pieces of the page;
 * the admin can move or hide them and put text, banners or products around them. If the layout cannot be loaded,
 * the built-in pieces are shown in their normal order, so the page never goes blank.
 */
export function MainPage({ slug, parts, order }: { slug: string; parts: Record<string, ReactNode | ((content: any) => ReactNode)>; order?: string[] }) {
  const p = useLoad<any>(() => storeApi(`pages/${encodeURIComponent(slug)}`), [slug]);
  useEffect(() => {
    if (!p.data) return;
    if (p.data.metaTitle) document.title = p.data.metaTitle;
    if (p.data.metaDescription) {
      let m = document.querySelector('meta[name="description"]');
      if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'description'); document.head.appendChild(m); }
      m.setAttribute('content', p.data.metaDescription);
    }
  }, [p.data]);
  if (p.loading && !p.data) return <Spinner />;
  if (!p.data) return <>{(order ?? Object.keys(parts)).map((k) => <div key={k} className="mt-6 first:mt-0">{typeof parts[k] === 'function' ? (parts[k] as (c: any) => ReactNode)(undefined) : (parts[k] as ReactNode)}</div>)}</>;
  return <PageView page={p.data} parts={parts} />;
}
