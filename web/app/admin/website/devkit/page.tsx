'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, PageHeader, Spinner, useLoad } from '@/components/ui';
import { withBase } from '@/lib/base';

const TONE: Record<string, string> = { GET: 'green', POST: 'blue', PUT: 'amber', PATCH: 'amber', DELETE: 'red' };

export default function DevKit() {
  const d = useLoad<any>(() => api('/api/website/devkit'), []);
  const [open, setOpen] = useState<string | null>(null);
  if (!d.data) return d.error ? <p className="text-red-600">{d.error}</p> : <Spinner />;
  return (
    <>
      <PageHeader title="Dev kit" subtitle="Everything a developer needs to build pages, blocks and widgets for the shop." actions={<><Link className="btn-secondary" href="/admin/website/widgets">Widgets</Link><a className="btn-secondary" href={d.data.swagger} target="_blank" rel="noreferrer">Full API (Swagger)</a></>} />
      <div className="space-y-4">
        <Card title="How widgets work"><ul className="list-disc space-y-1 p-4 pl-8 text-sm text-slate-700">{d.data.widgets.map((t: string, i: number) => <li key={i}>{t.split('`').map((p, k) => (k % 2 ? <code key={k} className="rounded bg-slate-100 px-1 font-mono text-xs">{p}</code> : p))}</li>)}</ul>
          <pre className="mx-4 mb-4 overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{`<div id="list"></div>
<script>
  dokan.get("/api/store/products?onSale=1&pageSize=4").then(function (r) {
    document.getElementById("list").innerHTML = r.rows.map(function (p) {
      return "<a href='#' onclick=\\"dokan.go('/p/" + p.slug + "')\\">" + p.name + "</a>";
    }).join(" · ");
  });
</script>`}</pre></Card>
        <Card title="Block types and their settings">
          <div className="divide-y divide-slate-100">{d.data.blocks.map((b: any) => (
            <div key={b.type} className="p-4"><div className="font-medium text-slate-900">{b.type} <span className="font-normal text-slate-500">· {b.summary}</span></div>
              <pre className="mt-2 overflow-x-auto rounded bg-slate-50 p-3 text-xs">{JSON.stringify(b.config, null, 2)}</pre></div>
          ))}</div>
          <p className="px-4 pb-4 text-sm text-slate-500">Open any page in Website &gt; Pages and use "Layout as JSON" to read or edit its blocks directly.</p>
        </Card>
        <Card title="Shop API (/api/store)">
          <div className="divide-y divide-slate-100">{d.data.storeApi.map((e: any) => {
            const key = e.method + e.path;
            return (
              <div key={key} className="p-3 text-sm">
                <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === key ? null : key)}>
                  <Badge tone={TONE[e.method]}>{e.method}</Badge><code className="font-mono text-slate-900">{e.path}</code>{e.auth === 'shopper' && <Badge tone="amber">shopper login</Badge>}<span className="text-slate-500">{e.summary}</span>
                </button>
                {open === key && (
                  <div className="mt-2 space-y-2 pl-1">
                    {e.params && <div className="text-slate-600"><b>Inputs:</b> {e.params}</div>}
                    {e.example && <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(e.example, null, 2)}</pre>}
                    {e.method === 'GET' && e.auth === 'public' && !e.path.includes(':') && <button className="btn-secondary btn-sm" onClick={async () => { const r = await fetch(withBase(e.path)); alert((await r.text()).slice(0, 1500)); }}>Try it</button>}
                  </div>
                )}
              </div>
            );
          })}</div>
        </Card>
      </div>
    </>
  );
}
