'use client';
import { BUILTIN_LABEL } from '@/components/blocks';
import { ReactNode, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Field, useLoad } from '@/components/ui';
import { ProductPicker } from '@/components/pickers';
import { PLACEMENT } from '@/components/marketing';
import { flattenCategories } from '@/lib/format';

export const BLOCK_INFO: Record<string, { label: string; help: string; start: Record<string, unknown> }> = {
  BANNERS: { label: 'Banners', help: 'A slider or tiles of banners from Marketing > Banners.', start: { mode: 'PLACEMENT', placement: 'HOME_TOP', layout: 'TILES' } },
  PRODUCTS: { label: 'Product list', help: 'New, on sale, best sellers, a category, a store, or products you pick by hand.', start: { source: 'NEW', limit: 12, layout: 'GRID' } },
  CATEGORIES: { label: 'Categories', help: 'Shortcuts to categories, as chips or tiles.', start: { ids: [], style: 'CHIPS' } },
  STORES: { label: 'Featured stores', help: 'Highlight some of your sellers.', start: { sellerIds: [] } },
  TEXT: { label: 'Text', help: 'A heading and a few lines of plain text.', start: { heading: '', body: '', align: 'LEFT' } },
  BUILTIN: { label: 'Built-in part of the page', help: 'Part of the page that is built into the site. You can move it or hide it.', start: {} },
  WIDGET: { label: 'Custom widget', help: 'HTML, CSS and JavaScript written by a developer (Website > Widgets).', start: {} },
};
export const SOURCE_LABEL: Record<string, string> = { NEW: 'Newest products', SALE: 'On sale now', BEST: 'Best sellers (last 30 days)', CATEGORY: 'A category', SELLER: 'One store', HAND: 'Products I pick' };

/** A tick list for choosing several items, kept in the order they were ticked. */
function Multi({ options, value, onChange, max, empty }: { options: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; max: number; empty: string }) {
  const [q, setQ] = useState('');
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      {value.length > 0 && (
        <ol className="mb-2 space-y-1 text-sm">
          {value.map((id, i) => (
            <li key={id} className="flex items-center gap-2 rounded bg-slate-50 px-2 py-1">
              <span className="flex-1 truncate">{options.find((o) => o.id === id)?.label ?? 'Removed item'}</span>
              <button type="button" className="px-1 text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => { const n = [...value]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} aria-label="Move up">▲</button>
              <button type="button" className="px-1 text-slate-500 disabled:opacity-30" disabled={i === value.length - 1} onClick={() => { const n = [...value]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; onChange(n); }} aria-label="Move down">▼</button>
              <button type="button" className="px-1 text-red-600" onClick={() => onChange(value.filter((x) => x !== id))} aria-label="Remove">✕</button>
            </li>
          ))}
        </ol>
      )}
      {options.length === 0 ? <p className="text-sm text-slate-500">{empty}</p> : (
        <>
          <input className="input mb-1" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-40 overflow-y-auto rounded border border-slate-200">
            {shown.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-2 px-2 py-1 text-sm hover:bg-slate-50">
                <input type="checkbox" checked={value.includes(o.id)} disabled={!value.includes(o.id) && value.length >= max} onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))} /> {o.label}
              </label>
            ))}
          </div>
          <div className="mt-1 text-xs text-slate-500">{value.length} of {max} chosen. Use the arrows to change the order.</div>
        </>
      )}
    </div>
  );
}

function ProductPick({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const missing = value.filter((id) => !names[id]);
    if (!missing.length) return;
    Promise.all(missing.map((id) => api<any>(`/api/products/${id}`).then((p) => [id, p.name] as const).catch(() => [id, 'Unavailable product'] as const))).then((r) => setNames((n) => ({ ...n, ...Object.fromEntries(r) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.join(',')]);
  return (
    <div>
      {value.length > 0 && (
        <ol className="mb-2 space-y-1 text-sm">
          {value.map((id, i) => (
            <li key={id} className="flex items-center gap-2 rounded bg-slate-50 px-2 py-1">
              <span className="flex-1 truncate">{names[id] ?? 'Loading…'}</span>
              <button type="button" className="px-1 text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => { const n = [...value]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} aria-label="Move up">▲</button>
              <button type="button" className="px-1 text-slate-500 disabled:opacity-30" disabled={i === value.length - 1} onClick={() => { const n = [...value]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; onChange(n); }} aria-label="Move down">▼</button>
              <button type="button" className="px-1 text-red-600" onClick={() => onChange(value.filter((x) => x !== id))} aria-label="Remove">✕</button>
            </li>
          ))}
        </ol>
      )}
      {value.length < 24 && <ProductPicker value={null} onPick={(p) => { if (p && !value.includes(p.id)) { setNames((n) => ({ ...n, [p.id]: p.name })); onChange([...value, p.id]); } }} />}
      <div className="mt-1 text-xs text-slate-500">{value.length} of 24 chosen. Only approved products from approved stores show on the shop.</div>
    </div>
  );
}

/** The settings of one block. `onChange` gets the whole config every time. */
export function BlockFields({ type, config, onChange }: { type: string; config: any; onChange: (c: any) => void }) {
  const set = (k: string, v: unknown) => onChange({ ...config, [k]: v });
  const cats = useLoad<any[]>(() => api('/api/categories'), []);
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'), []);
  const banners = useLoad<any[]>(() => (type === 'BANNERS' ? api('/api/banners') : Promise.resolve([])), [type]);
  const widgets = useLoad<any[]>(() => (type === 'WIDGET' ? api('/api/website/widgets') : Promise.resolve([])), [type]);
  const catOptions = flattenCategories(cats.data ?? []).map((c) => ({ id: c.id, label: c.label }));
  const sellerOptions = (sellers.data ?? []).map((s) => ({ id: s.id, label: s.name }));
  const sel = (k: string, list: [string, string][]) => <select className="input" value={config[k] ?? ''} onChange={(e) => set(k, e.target.value)}>{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;

  let body: ReactNode = null;
  if (type === 'BANNERS') body = (
    <>
      <Field label="Which banners"><select className="input" value={config.mode} onChange={(e) => onChange({ mode: e.target.value, layout: config.layout, ...(e.target.value === 'PLACEMENT' ? { placement: 'HOME_TOP' } : { bannerIds: [] }) })}><option value="PLACEMENT">Everything placed in one spot</option><option value="PICK">Banners I choose</option></select></Field>
      {config.mode === 'PLACEMENT'
        ? <Field label="Spot" hint="Banners switch on and off by their own dates in Marketing > Banners.">{sel('placement', Object.entries(PLACEMENT))}</Field>
        : <Field label="Banners"><Multi max={12} value={config.bannerIds ?? []} onChange={(v) => set('bannerIds', v)} options={(banners.data ?? []).map((b) => ({ id: b.id, label: `${b.title} (${PLACEMENT[b.placement]})` }))} empty="No banners yet. Add some in Marketing > Banners." /></Field>}
      <Field label="Layout">{sel('layout', [['TILES', 'Tiles side by side'], ['SLIDER', 'Slider, one at a time']])}</Field>
    </>
  );
  if (type === 'PRODUCTS') body = (
    <>
      <Field label="Which products">{sel('source', Object.entries(SOURCE_LABEL))}</Field>
      {config.source === 'CATEGORY' && <Field label="Category"><select className="input" value={config.categoryId ?? ''} onChange={(e) => set('categoryId', e.target.value)}><option value="">Choose…</option>{catOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>}
      {config.source === 'SELLER' && <Field label="Store"><select className="input" value={config.sellerId ?? ''} onChange={(e) => set('sellerId', e.target.value)}><option value="">Choose…</option>{sellerOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>}
      {config.source === 'HAND' && <Field label="Products, in the order shown"><ProductPick value={config.productIds ?? []} onChange={(v) => set('productIds', v)} /></Field>}
      {config.source !== 'HAND' && <Field label="How many products" hint="Multiples of 6 fill the rows on a wide screen. Shoppers can load more with See all.">{sel('limit', [...new Set([Number(config.limit ?? 12), 6, 12, 18, 24, 36, 48, 60])].sort((a, b) => a - b).map((n) => [String(n), String(n)] as [string, string]))}</Field>}
      <Field label="Layout">{sel('layout', [['GRID', 'Grid'], ['ROW', 'One scrolling row']])}</Field>
      <Field label={'"See all" link (optional)'} hint="An address on this shop, for example /shop?onSale=1"><input className="input" value={config.seeAllUrl ?? ''} onChange={(e) => set('seeAllUrl', e.target.value)} placeholder="/shop?sort=newest" /></Field>
    </>
  );
  if (type === 'CATEGORIES') body = (
    <>
      <Field label="Categories" hint="Leave empty to show every top-level category."><Multi max={24} value={config.ids ?? []} onChange={(v) => set('ids', v)} options={catOptions} empty="No categories yet." /></Field>
      <Field label="Style">{sel('style', [['CHIPS', 'Small chips'], ['TILES', 'Big tiles']])}</Field>
    </>
  );
  if (type === 'STORES') body = <Field label="Stores"><Multi max={12} value={config.sellerIds ?? []} onChange={(v) => set('sellerIds', v)} options={sellerOptions} empty="No approved stores yet." /></Field>;
  if (type === 'TEXT') body = (
    <>
      <Field label="Heading"><input className="input" maxLength={120} value={config.heading ?? ''} onChange={(e) => set('heading', e.target.value)} /></Field>
      <Field label="Text"><textarea className="input" rows={5} maxLength={4000} value={config.body ?? ''} onChange={(e) => set('body', e.target.value)} /></Field>
      <Field label="Alignment">{sel('align', [['LEFT', 'Left'], ['CENTER', 'Centre']])}</Field>
    </>
  );
  if (type === 'WIDGET') body = (
    <Field label="Widget" hint="Write widgets in Website > Widgets.">
      <select className="input" value={config.widgetId ?? ''} onChange={(e) => set('widgetId', e.target.value)}><option value="">Choose…</option>{(widgets.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}{w.isActive ? '' : ' (off)'}</option>)}</select>
    </Field>
  );
  return <div className="space-y-4">{body}</div>;
}

/** One line describing what a block shows, for the block list. */
export function describe(b: { type: string; config: any }, lookup: { cats: Record<string, string>; sellers: Record<string, string>; widgets: Record<string, string> }): string {
  const c = b.config ?? {};
  switch (b.type) {
    case 'BANNERS': return c.mode === 'PICK' ? `${(c.bannerIds ?? []).length} chosen banner(s), ${c.layout === 'SLIDER' ? 'slider' : 'tiles'}` : `${PLACEMENT[c.placement] ?? c.placement}, ${c.layout === 'SLIDER' ? 'slider' : 'tiles'}`;
    case 'PRODUCTS': return `${SOURCE_LABEL[c.source] ?? c.source}${c.source === 'CATEGORY' ? `: ${lookup.cats[c.categoryId] ?? '?'}` : c.source === 'SELLER' ? `: ${lookup.sellers[c.sellerId] ?? '?'}` : c.source === 'HAND' ? ` (${(c.productIds ?? []).length})` : `, ${c.limit}`}`;
    case 'CATEGORIES': return (c.ids ?? []).length ? `${c.ids.length} chosen` : 'All top-level categories';
    case 'STORES': return `${(c.sellerIds ?? []).length} store(s)`;
    case 'TEXT': return c.heading || String(c.body ?? '').slice(0, 60);
    case 'BUILTIN': return BUILTIN_LABEL[c.part] ?? String(c.part ?? '');
    case 'WIDGET': return lookup.widgets[c.widgetId] ?? 'Missing widget';
    default: return '';
  }
}
