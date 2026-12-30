'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, Field, useAction, useLoad } from '@/components/ui';

/** Keeps the seller's own stock in step with a Shopify store. The older import below stays for sellers who only want to bring products over. */
export function ShopifyStockCard() {
  const { busy, run } = useAction();
  const st = useLoad<any>(() => api('/api/shopify/connection'), []);
  const [shop, setShop] = useState('');
  const [token, setToken] = useState('');
  const [buffer, setBuffer] = useState('0');
  const [takeOver, setTakeOver] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const c = st.data;

  useEffect(() => {
    if (c?.connected) { setShop(c.shop); setBuffer(String(c.buffer)); setTakeOver(c.takeOver); setEnabled(c.enabled); }
  }, [c]);

  const save = async () => {
    const r = await run(() => api('/api/shopify/connection', { method: 'PUT', body: { shop, token: token.trim() || undefined, buffer: Math.max(0, Math.floor(Number(buffer) || 0)), takeOver, enabled } }), 'Saved');
    if (r) { setToken(''); setEditing(false); st.reload?.(); }
  };
  const syncNow = async () => {
    const r = await run(() => api<any>('/api/shopify/connection/sync', { method: 'POST' }));
    if (r) { setResult(r); st.reload?.(); }
  };
  const disconnect = async () => {
    if (!confirm('Disconnect Shopify? Stock numbers stay as they are, but they stop updating.')) return;
    const r = await run(() => api('/api/shopify/connection', { method: 'DELETE' }), 'Disconnected');
    if (r) { setResult(null); setShop(''); st.reload?.(); }
  };

  const last = result ?? c?.lastResult;
  const form = !c?.connected || editing;
  return (
    <Card title="Keep stock in step with Shopify">
      <div className="space-y-4 p-4 text-sm">
        <p className="text-slate-600">
          For products you keep in your own warehouse. We read the stock numbers from your Shopify store every {c?.everyMinutes ?? 15} minutes and copy them to your own stock here, so a sale on Shopify or on another marketplace that updates Shopify shows up on 24Dokan too.
        </p>

        {c?.connected && !editing && (
          <div className="rounded border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-slate-900">{c.shop}</b>
              <span className="text-xs text-slate-500">token ending {c.tokenHint}</span>
              {!c.enabled && <span className="rounded bg-amber-50 px-2 py-0.5 text-xs text-amber-800">paused</span>}
              <span className="ml-auto flex gap-2">
                <button className="btn-primary btn-sm" disabled={busy} onClick={syncNow}>{busy ? 'Syncing…' : 'Sync now'}</button>
                <button className="btn-secondary btn-sm" onClick={() => setEditing(true)}>Settings</button>
                <button className="btn-secondary btn-sm" disabled={busy} onClick={disconnect}>Disconnect</button>
              </span>
            </div>
            <div className="mt-2 text-xs text-slate-500">
              {c.lastSyncAt ? `Last checked ${new Date(c.lastSyncAt).toLocaleString()}` : 'Not synced yet'}
              {c.buffer > 0 && ` · holding back ${c.buffer} per variation`}
            </div>
            {c.lastError && <p className="mt-2 rounded bg-red-50 p-2 text-red-800">The last sync failed: {c.lastError}</p>}
          </div>
        )}

        {last && !(c?.lastError && !result) && (
          <div className="rounded bg-emerald-50 p-3 text-emerald-900">
            <b>{last.updated}</b> variation{last.updated === 1 ? '' : 's'} updated, {last.unchanged} already right
            {last.switched > 0 && `, ${last.switched} product${last.switched === 1 ? '' : 's'} switched to "kept by me"`}
            {last.untracked > 0 && `, ${last.untracked} not tracked in Shopify`}.
            {last.unmatchedCount > 0 && (
              <details className="mt-1 text-amber-900"><summary className="cursor-pointer">{last.unmatchedCount} Shopify variation{last.unmatchedCount === 1 ? '' : 's'} did not match a product here</summary>
                <ul className="mt-1 list-disc pl-5">{last.unmatched.map((u: any, i: number) => <li key={i}>{u.title}{u.sku ? ` (${u.sku})` : ''}</li>)}</ul>
                <p className="mt-1 text-xs">Products match by their variation code, or by their Shopify handle and options. Import them from Shopify below first, or make the codes the same.</p>
              </details>
            )}
          </div>
        )}

        {form && (
          <div className="space-y-4 rounded border border-slate-200 p-3">
            <Field label="Shop address" hint="The permanent address, like my-shop.myshopify.com (Shopify admin, Settings, Domains).">
              <input className="input" placeholder="my-shop.myshopify.com" value={shop} onChange={(e) => setShop(e.target.value)} />
            </Field>
            <Field label={c?.connected ? 'Admin API access token (leave empty to keep the saved one)' : 'Admin API access token'} hint="Starts with shpat_. It is stored encrypted and never shown again.">
              <input className="input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={c?.connected ? `ending ${c.tokenHint}` : 'shpat_…'} />
            </Field>
            <details className="text-slate-600">
              <summary className="cursor-pointer text-slate-800">How do I get the token?</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>In Shopify admin open <b>Settings</b>, then <b>Apps and sales channels</b>, then <b>Develop apps</b>.</li>
                <li>Click <b>Create an app</b> and name it "24Dokan stock".</li>
                <li>Under <b>Configuration</b>, choose <b>Admin API integration</b> and tick <b>read_products</b> and <b>read_inventory</b> only.</li>
                <li>Click <b>Install app</b>, then <b>Reveal token once</b> and paste it above.</li>
              </ol>
            </details>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Hold back per variation" hint="Units we do not offer, so a sale elsewhere between two syncs cannot oversell.">
                <input className="input" inputMode="numeric" value={buffer} onChange={(e) => setBuffer(e.target.value)} />
              </Field>
              <div className="space-y-2 pt-6">
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={takeOver} onChange={(e) => setTakeOver(e.target.checked)} /> <span>Switch the products it finds to "kept by me", so these numbers are the ones shoppers can buy</span></label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Keep syncing automatically</label>
              </div>
            </div>
            <div className="flex gap-2">
              <button className="btn-primary" disabled={busy || !shop.trim() || (!c?.connected && !token.trim())} onClick={save}>{busy ? 'Checking with Shopify…' : c?.connected ? 'Save' : 'Connect and check'}</button>
              {editing && <button className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>}
            </div>
          </div>
        )}

        <p className="text-xs text-slate-500">
          Shopify is the master here: a sale made on 24Dokan lowers the number on 24Dokan straight away, but Shopify does not know about it until you adjust it there, and the next sync puts Shopify's number back. Hold back a few units to stay safe, and update Shopify when you ship a 24Dokan order.
        </p>
      </div>
    </Card>
  );
}
