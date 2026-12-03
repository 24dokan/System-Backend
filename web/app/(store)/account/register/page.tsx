'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Field, Spinner, useAction } from '@/components/ui';
import { useCustomer } from '@/lib/store';

const safe = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/account');

function Form() {
  const { register } = useCustomer();
  const router = useRouter();
  const next = safe(useSearchParams().get('next'));
  const { busy, run } = useAction();
  const [v, setV] = useState({ name: '', email: '', phone: '', password: '', marketingOptIn: false });
  const set = (k: string) => (e: any) => setV({ ...v, [k]: e.target.value });
  const ok = v.name.trim().length >= 2 && v.email.includes('@') && v.password.length >= 10;
  return (
    <form className="mx-auto max-w-sm space-y-4 rounded-lg border border-slate-200 bg-white p-6" onSubmit={async (e) => { e.preventDefault(); if (await run(() => register({ name: v.name, email: v.email, password: v.password, phone: v.phone || undefined, marketingOptIn: v.marketingOptIn }).then(() => true))) router.replace(next); }}>
      <h1 className="text-xl font-semibold text-slate-900">Create your account</h1>
      <Field label="Full name"><input className="input" autoComplete="name" value={v.name} onChange={set('name')} autoFocus /></Field>
      <Field label="Email"><input className="input" type="email" autoComplete="email" value={v.email} onChange={set('email')} /></Field>
      <Field label="Phone (optional)"><input className="input" autoComplete="tel" value={v.phone} onChange={set('phone')} /></Field>
      <Field label="Password (at least 10 characters)"><input className="input" type="password" autoComplete="new-password" value={v.password} onChange={set('password')} /></Field>
      <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={v.marketingOptIn} onChange={(e) => setV({ ...v, marketingOptIn: e.target.checked })} /> Send me news and offers by email</label>
      <button className="btn-primary w-full" disabled={busy || !ok}>Sign up</button>
      <p className="text-center text-sm text-slate-500">Already have an account? <Link href={`/account/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
    </form>
  );
}
export default function Register() { return <Suspense fallback={<Spinner />}><Form /></Suspense>; }
