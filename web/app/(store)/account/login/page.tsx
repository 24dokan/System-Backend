'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Field, Spinner, useAction } from '@/components/ui';
import { useCustomer } from '@/lib/store';

const safe = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/account');

function Form() {
  const { login } = useCustomer();
  const router = useRouter();
  const next = safe(useSearchParams().get('next'));
  const { busy, run } = useAction();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <form className="mx-auto max-w-sm space-y-4 rounded-lg border border-slate-200 bg-white p-6" onSubmit={async (e) => { e.preventDefault(); if (await run(() => login(email, password).then(() => true))) router.replace(next); }}>
      <h1 className="text-xl font-semibold text-slate-900">Log in</h1>
      <Field label="Email"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
      <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      <button className="btn-primary w-full" disabled={busy || !email || !password}>Log in</button>
      <p className="text-center text-sm text-slate-500">New here? <Link href={`/account/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </form>
  );
}
export default function Login() { return <Suspense fallback={<Spinner />}><Form /></Suspense>; }
