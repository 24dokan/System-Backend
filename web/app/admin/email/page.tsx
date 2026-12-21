'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { PagerBar, Table, qs, useDebounced } from '@/components/inventory';
import { date } from '@/lib/format';

const TONE: Record<string, string> = { SENT: 'green', FAILED: 'red', LOGGED: 'amber' };
const LABEL: Record<string, string> = { SENT: 'Sent', FAILED: 'Failed', LOGGED: 'Not sent (email off)' };

export default function EmailPage() {
  const status = useLoad<any>(() => api('/api/email/status'));
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 300);
  const [page, setPage] = useState(1);
  const log = useLoad<any>(() => api(`/api/email/log${qs({ search: dq, page, pageSize: 25 })}`), [dq, page]);
  const [to, setTo] = useState('');
  const [result, setResult] = useState<{ status: string; error: string | null } | null>(null);
  const { busy, run } = useAction();
  const s = status.data;
  return (
    <>
      <PageHeader title="Email" subtitle="Check that email is connected, send a test, and see every message the system tried to send." />
      <Card title="Connection">
        {!s ? <Spinner /> : s.configured ? (
          <div className="space-y-1 p-4 text-sm">
            <div><Badge tone="green">Connected</Badge> Mail goes out through <b>{s.host}</b> as <b>{s.from}</b>.</div>
            {!s.siteUrl && <div className="text-amber-700">PUBLIC_WEB_URL is not set, so emails cannot contain links yet. Set it to the address of this site, for example https://app.24dokan.com</div>}
          </div>
        ) : (
          <div className="space-y-2 p-4 text-sm text-slate-700">
            <div><Badge tone="amber">Not connected</Badge> No email is being sent. Every message is only written to the list below.</div>
            <p>To connect it, add these lines to the server&rsquo;s <code>.env.production</code> file and restart the api. Any provider that offers SMTP works (Resend, Postmark, Amazon SES, your domain&rsquo;s mailbox):</p>
            <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{`MAIL_HOST=smtp.your-provider.com
MAIL_PORT=587
MAIL_USER=...
MAIL_PASS=...
MAIL_FROM=24Dokan <no-reply@24dokan.com>
PUBLIC_WEB_URL=https://app.24dokan.com`}</pre>
            <p className="text-xs text-slate-500">Keep the password out of chat and email. Port 465 is encrypted from the start; port 587 is upgraded automatically.</p>
          </div>
        )}
        <form className="flex flex-wrap items-end gap-2 border-t border-slate-100 p-4" onSubmit={async (e) => { e.preventDefault(); setResult(null); const r = await run(() => api<any>('/api/email/test', { method: 'POST', body: { to } })); if (r) { setResult(r); log.reload(); } }}>
          <Field label="Send a test email to"><input className="input w-72" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="you@example.com" /></Field>
          <button className="btn-primary" disabled={busy || !to}>Send test</button>
          {result && <span className={`text-sm ${result.status === 'SENT' ? 'text-green-700' : result.status === 'LOGGED' ? 'text-amber-700' : 'text-red-700'}`}>{result.status === 'SENT' ? 'Sent. Check the inbox (and spam).' : result.status === 'LOGGED' ? 'Email is not connected, so nothing was sent.' : `Failed: ${result.error ?? 'unknown error'}`}</span>}
        </form>
      </Card>
      <div className="mt-5" />
      <Card title="Sent emails"><div className="space-y-3 p-4">
        <input className="input max-w-xs" placeholder="Search by address or subject" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        {log.data && <PagerBar page={log.data.page} pageSize={log.data.pageSize} total={log.data.total} onPage={setPage} />}
        <Table head={['When', 'To', 'Subject', 'Kind', 'Result']} empty={log.data && !log.data.rows.length ? 'Nothing has been sent yet.' : undefined}>
          {(log.data?.rows ?? []).map((r: any) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap">{date(r.createdAt)}</td>
              <td>{r.to}</td>
              <td>{r.subject}</td>
              <td className="text-xs text-slate-500">{r.kind}</td>
              <td><Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>{r.status === 'FAILED' && r.error && <div className="mt-1 text-xs text-red-700">{r.error}</div>}</td>
            </tr>
          ))}
        </Table>
      </div></Card>
    </>
  );
}
