'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Badge, Card, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { date } from '@/lib/format';
import { useAuth } from '@/lib/auth';

export default function Widgets() {
  const { can } = useAuth();
  const router = useRouter();
  const list = useLoad<any[]>(() => api('/api/website/widgets'), []);
  const { busy, run } = useAction();
  return (
    <>
      <PageHeader title="Custom widgets" subtitle="HTML, CSS and JavaScript blocks you can place on any page. For developers."
        actions={<>
          <Link className="btn-secondary" href="/admin/website/devkit">Dev kit</Link>
          {can('website.code') && <button className="btn-primary" disabled={busy} onClick={async () => { const w = await run(() => api<any>('/api/website/widgets', { body: { name: 'New widget', html: '<p>Hello from a widget</p>', css: 'body{font-family:system-ui,sans-serif}' } })); if (w) router.push(`/admin/website/widgets/${w.id}`); }}>New widget</button>}
        </>} />
      {!list.data ? <Spinner /> : !list.data.length ? <p className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">No widgets yet.</p> : (
        <Card>
          <Table head={['Name', 'Used on', 'Height', 'Status', 'Changed', '']}>
            {list.data.map((w) => (
              <tr key={w.id}>
                <td className="px-4 py-3 font-medium"><Link href={`/admin/website/widgets/${w.id}`}>{w.name}</Link></td>
                <td className="px-4 py-3 text-slate-600">{w.usedOn.length ? w.usedOn.map((p: any) => p.title).join(', ') : <span className="text-slate-400">Not placed</span>}</td>
                <td className="px-4 py-3">{w.heightPx}px</td>
                <td className="px-4 py-3"><Badge tone={w.isActive ? 'green' : 'gray'}>{w.isActive ? 'On' : 'Off'}</Badge></td>
                <td className="px-4 py-3 text-slate-500">{date(w.updatedAt)}</td>
                <td className="px-4 py-3 text-right"><Link className="btn-secondary btn-sm" href={`/admin/website/widgets/${w.id}`}>{can('website.code') ? 'Edit code' : 'View code'}</Link></td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
