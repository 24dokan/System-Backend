'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Empty, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { Pager, Paged } from '@/components/inventory';

const KIND: Record<string, [string, string]> = {
  PRODUCT_APPROVED: ['green', 'Product'], PRODUCT_REJECTED: ['red', 'Product'], EDIT_APPROVED: ['green', 'Product'], EDIT_REJECTED: ['red', 'Product'],
  ORDER_PLACED: ['blue', 'Order'], ORDER_SHIPPED: ['green', 'Order'], PAYOUT_CREATED: ['purple', 'Payout'], PAYOUT_PAID: ['green', 'Payout'], PAYOUT_CANCELLED: ['gray', 'Payout'],
  ACCOUNT_APPROVED: ['green', 'Account'], ACCOUNT_STATUS: ['amber', 'Account'], PLAN_ACTIVE: ['green', 'Package'],
};
const when = (s: string) => new Date(s).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' });

/** What happened to the store: changes by the admin team and orders from customers. */
export default function Notifications() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const list = useLoad<Paged<any> & { unread: number }>(() => api(`/api/notifications?page=${page}&pageSize=20${unreadOnly ? '&unread=true' : ''}`), [page, unreadOnly]);
  const { busy, run } = useAction();
  const changed = () => window.dispatchEvent(new Event('notifications-changed'));
  const markAll = async () => { if (await run(() => api('/api/notifications/read', { method: 'POST', body: {} }))) { changed(); list.reload(); } };
  const open = async (n: any) => { if (!n.readAt) { await api('/api/notifications/read', { method: 'POST', body: { ids: [n.id] } }).catch(() => {}); changed(); } };

  return (
    <>
      <PageHeader title="Notifications" subtitle="Changes the team made to your store, and what customers did."
        actions={<><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} /> Unread only</label>
          <button className="btn-secondary" disabled={busy || !list.data?.unread} onClick={markAll}>Mark all as read{list.data?.unread ? ` (${list.data.unread})` : ''}</button></>} />
      {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
      <Card className="!p-0">
        {!list.data ? <Spinner /> : !list.data.rows.length ? <Empty>{unreadOnly ? 'Nothing unread.' : 'Nothing has happened yet. Updates from the team and your customers will show up here.'}</Empty> : (
          <ul className="divide-y divide-slate-200">
            {list.data.rows.map((n) => {
              const [tone, label] = KIND[n.kind] ?? ['gray', 'Update'];
              const body = (
                <div className="flex items-start gap-3 px-5 py-4">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-brand'}`} aria-label={n.readAt ? 'Read' : 'Unread'} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone={tone}>{label}</Badge><span className={n.readAt ? 'text-slate-700' : 'font-semibold text-slate-900'}>{n.title}</span></div>
                    {n.body && <p className="mt-1 text-sm text-slate-600">{n.body}</p>}
                    <div className="mt-1 text-xs text-slate-400">{when(n.createdAt)}</div>
                  </div>
                </div>
              );
              return <li key={n.id}>{n.link && n.link.startsWith('/seller') ? <Link href={n.link} onClick={() => open(n)} className="block hover:bg-slate-50">{body}</Link> : <div onClick={() => open(n)}>{body}</div>}</li>;
            })}
          </ul>
        )}
        {list.data && <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </Card>
    </>
  );
}
