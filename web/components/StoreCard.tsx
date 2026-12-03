'use client';
import { Pic } from '@/components/store';

/** The public page of one store: banner, logo, about text, then its products. Also used by the admin preview. */
export function StoreHeaderCard({ s }: { s: any }) {
  return (
    <div className="mb-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="h-32 bg-brand-soft sm:h-44"><Pic id={s.bannerMediaId} className="h-full w-full" alt="" /></div>
      <div className="flex flex-wrap items-start gap-4 px-5 pb-5">
        <Pic id={s.logoMediaId} className="-mt-10 h-20 w-20 shrink-0 rounded-full border-4 border-white bg-white" alt="" />
        <div className="min-w-0 flex-1 pt-2">
          <h1 className="text-xl font-semibold text-slate-900">{s.name}</h1>
          <div className="text-sm text-slate-500">{s.productCount} product{s.productCount === 1 ? '' : 's'}{s.location ? ` · ${s.location}` : ''} · On 24Dokan since {new Date(s.createdAt).toLocaleDateString('en-MY', { month: 'short', year: 'numeric' })}</div>
          {s.about && <p className="mt-2 max-w-3xl whitespace-pre-line text-sm text-slate-600">{s.about}</p>}
        </div>
      </div>
    </div>
  );
}

