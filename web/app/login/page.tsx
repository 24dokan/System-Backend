'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthPage } from '@/components/AuthForm';
import { useAction } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function Login() {
  const { login } = useAuth();
  const router = useRouter();
  const { busy, run } = useAction();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /** Set once the server says this account needs a code from an authenticator app. */
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const go = async (fn: () => Promise<any>) => { const u = await run(fn); if (u) router.replace(u.role === 'ADMIN' ? '/admin' : u.role === 'SELLER' ? '/seller' : '/'); };

  /** Signs in, and switches to the second step when the account asks for a code. */
  const signIn = () =>
    go(async () => {
      try {
        return await login(email.trim(), password, useRecovery ? undefined : code.trim() || undefined, useRecovery ? code.trim() : undefined);
      } catch (e: any) {
        if (e?.twoFactorRequired) { setNeedsCode(true); return null; }
        throw e;
      }
    });

  return (
    <AuthPage
      title="Sign in"
      subtitle="Staff and sellers sign in here."
      footer={<>New seller? <Link href="/become-a-seller" className="text-brand hover:underline">See the packages</Link> to sign up.</>}
    >
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); signIn(); }}>
        <input className="input" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {needsCode && (
          <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3">
            <div className="text-sm text-slate-700">
              {useRecovery ? 'Type one of your printed recovery codes.' : 'Open your authenticator app and type the 6 digit code.'}
            </div>
            <input
              className="input" inputMode={useRecovery ? 'text' : 'numeric'} autoComplete="one-time-code" autoFocus
              placeholder={useRecovery ? 'ABCDE-FGHIJ' : '123456'} value={code} onChange={(e) => setCode(e.target.value)}
            />
            <button type="button" className="text-sm text-brand hover:underline" onClick={() => { setUseRecovery(!useRecovery); setCode(''); }}>
              {useRecovery ? 'Use the app code instead' : 'I do not have my phone'}
            </button>
          </div>
        )}
        <button className="btn-secondary w-full" disabled={busy || !email || !password || (needsCode && !code.trim())}>
          {needsCode ? 'Check code and sign in' : 'Sign in'}
        </button>
      </form>
    </AuthPage>
  );
}
