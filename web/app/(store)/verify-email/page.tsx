'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Spinner } from '@/components/ui';
import { api } from '@/lib/api';

/** Where the link in the verification email lands. Works for shoppers, sellers and staff. */
function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<{ ok: boolean; email?: string; staff?: boolean; error?: string } | null>(null);
  useEffect(() => {
    if (!token) { setState({ ok: false, error: 'This link is incomplete. Open the link from your email again.' }); return; }
    api<any>('/api/email/verify', { method: 'POST', body: { token } })
      .then((r) => setState({ ok: true, email: r.email, staff: r.audience === 'STAFF' }))
      .catch((e) => setState({ ok: false, error: e.message || 'This link did not work.' }));
  }, [token]);
  if (!state) return <Spinner />;
  return (
    <div className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center">
      {state.ok ? (
        <>
          <div className="text-3xl">✓</div>
          <h1 className="mt-2 text-xl font-semibold text-slate-900">Email confirmed</h1>
          <p className="mt-2 text-sm text-slate-600">{state.email} is now confirmed.</p>
          <Link href={state.staff ? '/login' : '/account'} className="btn-primary mt-5 inline-block">{state.staff ? 'Log in' : 'Go to my account'}</Link>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold text-slate-900">This link did not work</h1>
          <p className="mt-2 text-sm text-slate-600">{state.error}</p>
          <p className="mt-4 text-sm text-slate-500">Log in and use <b>Send the link again</b> to get a fresh one.</p>
          <Link href="/account" className="btn-secondary mt-5 inline-block">My account</Link>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return <Suspense fallback={<Spinner />}><Verify /></Suspense>;
}
