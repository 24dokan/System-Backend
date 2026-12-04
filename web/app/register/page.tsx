'use client';
/**
 * Public seller sign-up. Reached from the Become a seller page by picking a package, so the chosen
 * package arrives as ?package=<id>.
 *
 * Three steps: the account details, how the seller will pay, and then what happens next with the
 * bank details. The account is only created when the last step is submitted, because the bank
 * details come from an endpoint that needs a seller login to read.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import { useAction } from '@/components/ui';

type Pkg = {
  id: string; name: string; tagline: string | null; priceMinor: number | null; currency: string;
  per: string | null; isContactUs: boolean; limits: string[];
};
type Bank = { bankName: string; accountName: string; accountNumber: string; referenceHint?: string | null } | null;

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-slate-500">Loading…</div>}>
      <Register />
    </Suspense>
  );
}

function Register() {
  const params = useSearchParams();
  const packageId = params.get('package');
  const { registerSeller } = useAuth();
  const { busy, run } = useAction();

  const [packages, setPackages] = useState<Pkg[] | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [method, setMethod] = useState<'BANK' | 'ONLINE'>('BANK');
  const [bank, setBank] = useState<Bank>(null);
  const [problem, setProblem] = useState('');
  /** True when the account was made but asking for the package did not go through. */
  const [planFailed, setPlanFailed] = useState(false);

  const [form, setForm] = useState({ brandName: '', contactFirstName: '', contactLastName: '', email: '', contactPhone: '', password: '' });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => { api<Pkg[]>('/api/store/packages').then(setPackages).catch(() => setPackages([])); }, []);

  const chosen = packages?.find((p) => p.id === packageId) ?? null;
  const step1Ready = form.brandName.trim().length >= 2 && form.email.includes('@') && form.password.length >= 10;

  /** Creates the account, asks for the chosen package, then reads the bank details to show. */
  const submit = () =>
    run(async () => {
      setProblem('');
      try {
        await registerSeller(form.brandName.trim(), form.email.trim(), form.password, {
          contactFirstName: form.contactFirstName.trim() || undefined,
          contactLastName: form.contactLastName.trim() || undefined,
          contactPhone: form.contactPhone.trim() || undefined,
        });
      } catch (e: any) {
        setProblem(e.message || 'We could not create the account');
        throw e;
      }
      // Now signed in as a seller, so these two need no extra sign-in step.
      if (chosen && !chosen.isContactUs) {
        await api('/api/subscriptions', { body: { packageId: chosen.id } }).catch(() => setPlanFailed(true));
      }
      setBank(await api<Bank>('/api/payment-instruction').catch(() => null));
      setStep(3);
    });

  if (step === 3) return <Done chosen={chosen} bank={bank} method={method} planFailed={planFailed} />;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
      <Link href="/become-a-seller" className="text-sm text-brand hover:underline">&larr; Back to packages</Link>
      <h1 className="mt-3 text-2xl font-bold text-slate-900 md:text-3xl">Open your seller account</h1>
      <Steps step={step} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="card p-6">
          {step === 1 ? (
            <>
              <h2 className="font-semibold text-slate-900">Your details</h2>
              <p className="mt-1 text-sm text-slate-600">
                Enough to open the account. You add your company, bank and e-invoicing details afterwards, before we approve the account.
              </p>
              {problem && <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <L label="Store name" hint="What shoppers will see" full>
                  <input className="input" value={form.brandName} onChange={set('brandName')} placeholder="Nur Beauty" />
                </L>
                <L label="First name"><input className="input" value={form.contactFirstName} onChange={set('contactFirstName')} /></L>
                <L label="Last name"><input className="input" value={form.contactLastName} onChange={set('contactLastName')} /></L>
                <L label="Email" hint="You sign in with this">
                  <input className="input" type="email" autoComplete="username" value={form.email} onChange={set('email')} />
                </L>
                <L label="Phone"><input className="input" value={form.contactPhone} onChange={set('contactPhone')} placeholder="012-345 6789" /></L>
                <L label="Password" hint="At least 10 characters" full>
                  <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
                </L>
              </div>
              <button className="btn-primary mt-6" disabled={!step1Ready} onClick={() => setStep(2)}>Continue to payment</button>
            </>
          ) : (
            <>
              <h2 className="font-semibold text-slate-900">How you will pay</h2>
              <p className="mt-1 text-sm text-slate-600">Nothing is charged now. We show you the details after your account is approved.</p>
              {problem && <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}

              <div className="mt-5 space-y-3">
                <button
                  type="button" onClick={() => setMethod('BANK')}
                  className={`flex w-full gap-3 rounded border p-4 text-left ${method === 'BANK' ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-slate-300 bg-white hover:bg-slate-50'}`}
                >
                  <span className={`mt-0.5 ${method === 'BANK' ? 'text-brand' : 'text-slate-300'}`} aria-hidden>●</span>
                  <span>
                    <span className="block font-medium text-slate-900">Bank transfer</span>
                    <span className="mt-1 block text-sm text-slate-600">
                      You transfer the amount to our account and we switch your package on once it arrives. The account details are shown on the next screen.
                    </span>
                  </span>
                </button>

                <div className="flex gap-3 rounded border border-dashed border-slate-300 bg-slate-50 p-4 text-left opacity-70">
                  <span className="mt-0.5 text-slate-300" aria-hidden>●</span>
                  <span>
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      Pay online
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">Coming soon</span>
                    </span>
                    <span className="mt-1 block text-sm text-slate-500">
                      Card and FPX payments are not switched on yet. Use bank transfer for now; we will add this and let you know.
                    </span>
                  </span>
                </div>
              </div>

              <div className="mt-6 flex gap-2">
                <button className="btn-secondary" onClick={() => setStep(1)} disabled={busy}>Back</button>
                <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Creating your account…' : 'Create my account'}</button>
              </div>
            </>
          )}
        </div>

        <Chosen chosen={chosen} packageId={packageId} loading={packages === null} />
      </div>
    </div>
  );
}

function Steps({ step }: { step: 1 | 2 | 3 }) {
  const names = ['Your details', 'Payment', 'Done'];
  return (
    <ol className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {names.map((n, i) => (
        <li key={n} className={i + 1 === step ? 'font-medium text-brand' : i + 1 < step ? 'text-slate-500' : 'text-slate-400'}>
          {i + 1}. {n}
        </li>
      ))}
    </ol>
  );
}

/** The package the seller picked, shown alongside the form so they can see what they are signing up to. */
function Chosen({ chosen, packageId, loading }: { chosen: Pkg | null; packageId: string | null; loading: boolean }) {
  return (
    <aside className="card h-fit p-5">
      <div className="text-sm font-semibold text-slate-900">Your package</div>
      {loading ? (
        <p className="mt-3 text-sm text-slate-500">Loading…</p>
      ) : !chosen ? (
        <>
          <p className="mt-3 text-sm text-slate-600">
            {packageId ? 'That package is no longer available.' : 'You have not picked a package yet.'}
          </p>
          <Link href="/become-a-seller" className="btn-secondary btn-sm mt-3">See packages</Link>
          <p className="mt-3 text-xs text-slate-500">You can also open the account now and pick a package afterwards.</p>
        </>
      ) : (
        <>
          <div className="mt-2 text-lg font-bold text-slate-900">{chosen.name}</div>
          {chosen.tagline && <p className="text-sm text-slate-600">{chosen.tagline}</p>}
          <div className="mt-3">
            {chosen.isContactUs ? (
              <span className="font-semibold text-slate-900">Price on request</span>
            ) : (
              <>
                <span className="text-2xl font-bold text-slate-900">{money(chosen.priceMinor, chosen.currency)}</span>
                {chosen.per && <span className="ml-1 text-sm text-slate-500">{chosen.per}</span>}
              </>
            )}
          </div>
          <ul className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm text-slate-700">
            {chosen.limits.map((l) => <li key={l}>✓ {l}</li>)}
          </ul>
          <Link href="/become-a-seller" className="mt-4 block text-sm text-brand hover:underline">Change package</Link>
        </>
      )}
    </aside>
  );
}

/** After the account exists: the bank details and what happens next. */
function Done({ chosen, bank, method, planFailed }: { chosen: Pkg | null; bank: Bank; method: 'BANK' | 'ONLINE'; planFailed: boolean }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 md:px-8">
      <div className="card p-6">
        <h1 className="text-2xl font-bold text-slate-900">Your account is open</h1>
        <p className="mt-2 text-slate-600">
          You are signed in. {chosen && !chosen.isContactUs ? <>We have noted that you want the <strong>{chosen.name}</strong> package.</> : null}
        </p>

        {planFailed && (
          <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Your account is open, but we could not record the package you picked. Please choose it again under Plan in your seller portal.
          </p>
        )}

        <h2 className="mt-6 font-semibold text-slate-900">What happens next</h2>
        <ol className="mt-2 space-y-2 text-sm text-slate-700">
          <li><strong>1.</strong> Fill in your company, bank and e-invoicing details on your profile. We need these before we can approve the account.</li>
          <li><strong>2.</strong> We review your details. You can add products while you wait.</li>
          <li><strong>3.</strong> Once approved, transfer the amount below. We switch your package on when the payment arrives, and your store goes live.</li>
        </ol>

        {method === 'BANK' && (
          <div className="mt-6 rounded border border-slate-200 bg-slate-50 p-4">
            <div className="font-semibold text-slate-900">
              Where to pay{chosen && !chosen.isContactUs ? <> — {money(chosen.priceMinor, chosen.currency)}</> : null}
            </div>
            {bank ? (
              <dl className="mt-3 grid grid-cols-[130px_1fr] gap-y-1.5 text-sm">
                <dt className="text-slate-500">Bank</dt><dd className="text-slate-900">{bank.bankName}</dd>
                <dt className="text-slate-500">Account name</dt><dd className="text-slate-900">{bank.accountName}</dd>
                <dt className="text-slate-500">Account number</dt><dd className="font-mono text-slate-900">{bank.accountNumber}</dd>
                {bank.referenceHint && (<><dt className="text-slate-500">Reference</dt><dd className="text-slate-900">{bank.referenceHint}</dd></>)}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                The bank details are not set up yet. They will appear on your Package &amp; payment screen once they are.
              </p>
            )}
            <p className="mt-3 text-xs text-slate-500">These details are always on your Package &amp; payment screen, so you do not need to save them now.</p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/seller/profile" className="btn-primary">Fill in my business details</Link>
          <Link href="/seller/plan" className="btn-secondary">Package &amp; payment</Link>
        </div>
      </div>
    </div>
  );
}

function L({ label, hint, full, children }: { label: string; hint?: string; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${full ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
