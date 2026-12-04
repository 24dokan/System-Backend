'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthPage } from '@/components/AuthForm';
import { useAction } from '@/components/ui';
import { useAuth } from '@/lib/auth';

// TEMPORARY demo access: these two buttons are a shortcut while the UI is being shown around.
// Normal staff sign-in is below them, and sellers can now sign themselves up at /register.
// These buttons sign in to two accounts that already exist (the admin comes from the backend seed,
// the demo seller is created the first time it is used). Override with NEXT_PUBLIC_DEMO_* in web/.env.local.
const ADMIN = {
  email: process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL || 'admin@example.com',
  password: process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD || 'change-me-now',
};
const SELLER = {
  email: process.env.NEXT_PUBLIC_DEMO_SELLER_EMAIL || 'demo-seller@example.com',
  password: process.env.NEXT_PUBLIC_DEMO_SELLER_PASSWORD || 'DemoSeller#2026',
  brand: 'Demo Seller',
};

export default function Login() {
  const { login, registerSeller } = useAuth();
  const router = useRouter();
  const { busy, run } = useAction();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /** Set once the server says this account needs a code from an authenticator app. */
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const go = async (fn: () => Promise<any>) => { const u = await run(fn); if (u) router.replace(u.role === 'ADMIN' ? '/admin' : u.role === 'SELLER' ? '/seller' : '/'); };
  const asAdmin = () => go(() => login(ADMIN.email, ADMIN.password));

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
  const asSeller = () => go(async () => {
    try { return await login(SELLER.email, SELLER.password); }
    catch (e: any) {
      if (e?.status && e.status !== 401) throw e; // backend problem: show it, do not try to register
      return await registerSeller(SELLER.brand, SELLER.email, SELLER.password);
    }
  });

  return (
    <AuthPage
      title="Sign in"
      subtitle="Staff and sellers sign in here. The two buttons below open demo accounts for a look around."
      footer={<>New seller? <Link href="/become-a-seller" className="text-brand hover:underline">See the packages</Link> to sign up.</>}
    >
      <div className="space-y-3">
        <button className="btn-primary w-full" disabled={busy} onClick={asAdmin}>{busy ? 'Opening…' : 'Open the back office (Administrator)'}</button>
        <button className="btn-secondary w-full" disabled={busy} onClick={asSeller}>{busy ? 'Opening…' : 'Open the seller portal (Demo Seller)'}</button>
      </div>
      <form className="mt-6 space-y-3 border-t border-slate-200 pt-5" onSubmit={(e) => { e.preventDefault(); signIn(); }}>
        <div className="text-sm font-medium text-slate-700">Staff sign in</div>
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
