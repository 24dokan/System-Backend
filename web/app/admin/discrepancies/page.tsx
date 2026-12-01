'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Badge, Card, PageHeader, Spinner, useLoad } from '@/components/ui';
import { date } from '@/lib/format';

const SEV: Record<string, string> = { high: 'red', medium: 'amber', low: 'gray' };

export default function Discrepancies() {
  const r = useLoad<any>(() => api('/api/discrepancies'));
  const d = r.data;
  return (
    <>
      <PageHeader title="Discrepancies" subtitle="Places where the numbers do not add up, or something has been waiting too long. Nothing here changes data."
        actions={<button className="btn-secondary" onClick={() => r.reload()} disabled={r.loading}>{r.loading ? 'Checking…' : 'Check again'}</button>} />
      {r.error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{r.error}</div>}
      {!d ? <Spinner /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded border border-slate-200 bg-white p-4 shadow-sm">
            {d.summary.problems === 0 ? <span className="font-medium text-emerald-700">All clear. Every check passed.</span> : <>
              <span className="font-medium">{d.summary.problems} thing(s) to look at</span>
              <Badge tone="red">{d.summary.high} urgent</Badge><Badge tone="amber">{d.summary.medium} to check</Badge><Badge tone="gray">{d.summary.low} minor</Badge></>}
            <span className="ml-auto text-xs text-slate-500">Checked {date(d.checkedAt)}</span>
          </div>
          {d.checks.map((c: any) => (
            <Card key={c.code} title={c.title} actions={c.total ? <Badge tone="amber">{c.total}</Badge> : <Badge tone="green">OK</Badge>}>
              <p className="mb-3 text-sm text-slate-500">{c.about}</p>
              {c.total === 0 ? <p className="text-sm text-emerald-700">Nothing found.</p> : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {c.findings.map((f: any, i: number) => (
                    <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                      <Badge tone={SEV[f.severity]}>{f.severity === 'high' ? 'Urgent' : f.severity === 'medium' ? 'Check' : 'Minor'}</Badge>
                      {f.link ? <Link href={f.link} className="font-medium text-brand">{f.ref}</Link> : <span className="font-medium">{f.ref}</span>}
                      <span className="text-slate-600">{f.detail}</span>
                    </li>
                  ))}
                  {c.total > c.findings.length && <li className="py-2 text-slate-500">…and {c.total - c.findings.length} more.</li>}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
