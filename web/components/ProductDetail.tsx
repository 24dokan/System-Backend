'use client';
import { money } from '@/lib/format';
import Thumb from '@/components/Thumb';

export const variationOf = (s: any) => [...(s.values ?? [])].sort((x: any, y: any) => x.optionValue.option.position - y.optionValue.option.position).map((v: any) => v.optionValue.value).join(' / ');

/** Everything the reviewer should check: photos, description, options, every variation and price, features. */
export function ProductDetail({ p }: { p: any }) {
  return (
    <div className="mt-3 space-y-4 border-t border-slate-100 pt-3 text-sm">
      {p.media?.length > 0 ? <div className="flex flex-wrap gap-2">{p.media.map((m: any) => m.media?.kind === 'IMAGE' ? <Thumb key={m.mediaId} mediaId={m.mediaId} size={72} /> : <span key={m.mediaId} className="grid h-[72px] w-[72px] place-items-center rounded-md bg-slate-100 text-xs text-slate-500">{m.media?.kind}</span>)}</div>
        : <div className="rounded-md bg-amber-50 p-2 text-amber-800">No photos uploaded.</div>}
      <div><div className="text-xs font-semibold uppercase text-slate-500">Category</div>{p.category?.name}</div>
      <div><div className="text-xs font-semibold uppercase text-slate-500">Description</div>{p.description ? <p className="whitespace-pre-line text-slate-700">{p.description}</p> : <span className="text-amber-700">No description.</span>}</div>
      {p.options?.length > 0 && <div><div className="text-xs font-semibold uppercase text-slate-500">Options</div>
        {p.options.map((o: any) => <div key={o.id}><b>{o.name}:</b> {o.values.map((v: any) => v.value).join(', ')}</div>)}</div>}
      {p.features?.length > 0 && <div><div className="text-xs font-semibold uppercase text-slate-500">Features</div>
        {p.features.map((f: any) => <div key={f.featureId}>{f.feature?.name ?? f.featureId}{f.value ? `: ${f.value}` : ''}</div>)}</div>}
      <div><div className="text-xs font-semibold uppercase text-slate-500">Variations ({p.skus.length})</div>
        <table className="tbl mt-1"><thead><tr><th>SKU</th><th>Variation</th><th>Price</th><th>Active</th></tr></thead>
          <tbody>{p.skus.map((s: any) => <tr key={s.id}><td className="font-mono text-xs">{s.code}</td><td>{variationOf(s) || '-'}</td><td>{money(s.priceMinor)}</td><td>{s.isActive ? 'Yes' : 'No'}</td></tr>)}</tbody></table></div>
    </div>
  );
}
