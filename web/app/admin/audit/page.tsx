'use client';
import { Fragment, useState } from 'react';
import { api } from '@/lib/api';
import { Card, Empty, Field, PageHeader, Spinner, useLoad } from '@/components/ui';

type Row = {
  id: string; by: string; role: string; method: string; path: string; action: string;
  statusCode: number; ip: string | null; body: unknown; createdAt: string;
};

const when = (s: string) => new Date(s).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' });

export default function AuditPage() {
  const [method, setMethod] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const q = new URLSearchParams({ page: String(page), pageSize: '50', ...(method ? { method } : {}), ...(search ? { search } : {}) });
  const { data, loading } = useLoad<{ rows: Row[]; total: number }>(() => api(`/api/audit?${q}`), [method, search, page]);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Every change made through the API by an administrator, staff member or seller. Nothing here can be edited or removed." />
      <Card>
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-3">
          <Field label="Search"><input className="input" placeholder="Action or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Field>
          <Field label="Kind of change">
            <select className="input" value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }}>
              <option value="">All</option>
              <option value="POST">Created (POST)</option>
              <option value="PUT">Replaced (PUT)</option>
              <option value="PATCH">Changed (PATCH)</option>
              <option value="DELETE">Removed (DELETE)</option>
            </select>
          </Field>
        </div>
        {loading ? <Spinner /> : !data?.rows.length ? <Empty>Nothing recorded yet.</Empty> : (
          <table className="tbl">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Result</th><th>From</th><th /></tr></thead>
            <tbody>
              {data.rows.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <td className="whitespace-nowrap">{when(r.createdAt)}</td>
                    <td>{r.by}<div className="text-xs text-slate-500">{r.role}</div></td>
                    <td className="font-mono text-xs">{r.action}</td>
                    <td className={r.statusCode >= 400 ? 'text-red-700' : 'text-slate-600'}>{r.statusCode}</td>
                    <td className="text-xs text-slate-500">{r.ip ?? '—'}</td>
                    <td className="text-right">
                      {r.body ? <button className="btn-secondary btn-sm" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Hide' : 'Details'}</button> : null}
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr>
                      <td colSpan={6} className="bg-slate-50">
                        <pre className="overflow-x-auto p-3 text-xs text-slate-700">{JSON.stringify(r.body, null, 2)}</pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex items-center justify-between border-t border-slate-200 p-4 text-sm text-slate-600">
          <span>{data?.total ?? 0} recorded</span>
          <span className="flex gap-2">
            <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Back</button>
            <button className="btn-secondary btn-sm" disabled={!data || page * 50 >= data.total} onClick={() => setPage(page + 1)}>Next</button>
          </span>
        </div>
      </Card>
    </>
  );
}
