'use client';
/** Two-step login: set up, switch off, and the printed recovery codes. Used by the account security screen. */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, Field, useAction } from '@/components/ui';
import { useAuth } from '@/lib/auth';

type Status = { enabled: boolean; pendingSetup: boolean; recoveryCodesLeft: number };
type Setup = { secret: string; otpauthUrl: string };

export function TwoFactorCard() {
  const { refresh } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const { busy, run } = useAction();

  const load = () => api<Status>('/api/auth/two-factor').then(setStatus).catch(() => setStatus(null));
  useEffect(() => { load(); }, []);

  const start = () => run(async () => {
    setSetup(await api<Setup>('/api/auth/two-factor/start', { body: { password } }));
    setPassword('');
  });
  const confirm = () => run(async () => {
    const r = await api<{ recoveryCodes: string[] }>('/api/auth/two-factor/confirm', { body: { code: code.trim() } });
    await refresh();
    setCodes(r.recoveryCodes);
    setSetup(null);
    setCode('');
    await load();
  });
  const stop = () => run(async () => {
    await api('/api/auth/two-factor/stop', { body: { password, code: code.trim() } });
    await refresh();
    setPassword('');
    setCode('');
    setCodes(null);
    await load();
  });

  if (!status) return <Card title="Two-step login"><div className="p-4 text-sm text-slate-500">Loading…</div></Card>;

  return (
    <Card title="Two-step login">
      <div className="space-y-4 p-4">
        <p className="text-sm text-slate-600">
          With two-step login on, signing in also needs a 6 digit code from an authenticator app on your phone,
          such as Google Authenticator or Microsoft Authenticator. A stolen password on its own is then not enough.
        </p>

        {codes && (
          <div className="rounded border border-amber-300 bg-amber-50 p-4">
            <div className="font-medium text-amber-900">Save these recovery codes now</div>
            <p className="mt-1 text-sm text-amber-800">
              Each one works once, for signing in without your phone. They are not shown again.
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm text-amber-900">
              {codes.map((c) => <li key={c}>{c}</li>)}
            </ul>
            <button className="btn-secondary btn-sm mt-3" onClick={() => setCodes(null)}>I have saved them</button>
          </div>
        )}

        {status.enabled && !codes && (
          <>
            <div className="text-sm text-slate-700">
              Two-step login is <span className="font-medium text-emerald-700">on</span>. {status.recoveryCodesLeft} recovery
              {status.recoveryCodesLeft === 1 ? ' code' : ' codes'} left.
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Your password"><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <Field label="Code from the app"><input className="input" inputMode="numeric" placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            </div>
            <button className="btn-danger" disabled={busy || !password || !code.trim()} onClick={stop}>Switch two-step login off</button>
          </>
        )}

        {!status.enabled && !setup && (
          <>
            <Field label="Your password" hint="Asked for so nobody else can switch this on from your screen">
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <button className="btn-primary" disabled={busy || !password} onClick={start}>Set up two-step login</button>
          </>
        )}

        {setup && (
          <div className="space-y-3">
            <div className="text-sm text-slate-700">
              In your authenticator app choose &ldquo;add account&rdquo;, then &ldquo;enter a setup key&rdquo;, and type this key:
            </div>
            <div className="break-all rounded border border-slate-200 bg-slate-50 p-3 font-mono text-sm">{setup.secret}</div>
            <div className="text-sm text-slate-500">
              The app then shows a 6 digit code that changes every 30 seconds. Type the code below to finish.
            </div>
            <Field label="Code from the app"><input className="input" inputMode="numeric" placeholder="123456" autoFocus value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <div className="flex gap-2">
              <button className="btn-primary" disabled={busy || code.trim().length !== 6} onClick={confirm}>Finish setting up</button>
              <button className="btn-secondary" disabled={busy} onClick={() => { setSetup(null); setCode(''); }}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Change your own password. Doing so signs every other device out. */
export function PasswordCard() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState<null | { pending: boolean; email?: string }>(null);
  const { busy, run } = useAction();

  const save = () => run(async () => {
    const r = await api<any>('/api/auth/change-password', { body: { current, password } });
    setCurrent('');
    setPassword('');
    setDone({ pending: !!r?.pending, email: r?.email });
  });

  return (
    <Card title="Your password">
      <div className="space-y-3 p-4">
        <p className="text-sm text-slate-600">Changing your password signs you out on every other device.</p>
        {done && (done.pending
          ? <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">We sent a link to <b>{done.email}</b>. Your new password takes effect when you open it (within an hour). Until then your old password still works.</div>
          : <div className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">Your password has been changed.</div>)}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
          <Field label="New password" hint="At least 10 characters"><input className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        </div>
        <button className="btn-primary" disabled={busy || !current || password.length < 10} onClick={save}>Change password</button>
      </div>
    </Card>
  );
}
