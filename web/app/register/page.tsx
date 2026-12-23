'use client';
/**
 * Public seller sign-up. Reached from the Become a seller page by picking a package, so the chosen
 * package arrives as ?package=<id>.
 *
 * Three steps of details (individual, company and bank, store), then how the seller will pay,
 * then what happens next with the bank details. The account is only created when the payment step is
 * submitted, because the bank details come from an endpoint that needs a seller login to read.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ShopProvider, storeApi, useCustomer } from '@/lib/store';
import { money } from '@/lib/format';
import { Problems, useAction } from '@/components/ui';
import { PROFILE_OPTIONS } from '@/lib/profile-options';

type Pkg = {
  id: string; name: string; tagline: string | null; priceMinor: number | null; currency: string;
  per: string | null; isContactUs: boolean; limits: string[];
};
type Bank = { bankName: string; accountName: string; accountNumber: string; referenceHint?: string | null } | null;

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-slate-500">Loading…</div>}>
      <ShopProvider><Gate /></ShopProvider>
    </Suspense>
  );
}

/**
 * Applying to sell needs a shopper account with a confirmed email first, so the form only opens for one.
 */
function Gate() {
  const params = useSearchParams();
  const { user, loading, reload } = useCustomer();
  const { busy, run } = useAction();
  const [sent, setSent] = useState(false);
  const back = `/register${params.toString() ? `?${params.toString()}` : ''}`;
  const next = encodeURIComponent(back);
  // True when the server reports the address as confirmed (or email is not running yet, so nobody could confirm it).
  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>;
  if (user && user.emailVerified !== false) return <Register account={user} />;

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <Link href="/become-a-seller" className="text-sm text-brand hover:underline">&larr; Back to packages</Link>
      <h1 className="mt-3 text-2xl font-bold text-slate-900">Before you apply to sell</h1>
      <p className="mt-2 text-sm text-slate-600">You need a 24Dokan account with a confirmed email address. You sign in to your seller account with the same email and password.</p>
      {!user ? (
        <div className="card mt-6 space-y-3 p-6">
          <div className="font-medium text-slate-900">1. Create an account, or sign in</div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/account/register?next=${next}`} className="btn-primary">Create an account</Link>
            <Link href={`/account/login?next=${next}`} className="btn-secondary">I already have one</Link>
          </div>
          <div className="text-sm text-slate-500">2. Confirm your email address from the link we send you. 3. Come back here to apply.</div>
        </div>
      ) : (
        <div className="card mt-6 space-y-3 p-6">
          <div className="font-medium text-slate-900">Confirm your email address</div>
          <p className="text-sm text-slate-600">We sent a link to <b>{user.email}</b>. Open it, then come back to this page and press the button below.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={() => run(async () => { await reload(); })}>I have confirmed it</button>
            <button className="btn-secondary" disabled={busy || sent} onClick={() => run(async () => { await storeApi('auth/resend-verification', { method: 'POST', body: {} }); setSent(true); })}>{sent ? 'Link sent' : 'Send the link again'}</button>
          </div>
          {sent && <p className="text-sm text-emerald-700">A new link is on its way. Check your spam folder too.</p>}
        </div>
      )}
    </div>
  );
}

function Register({ account }: { account: { email: string; name?: string } }) {
  const params = useSearchParams();
  const [packageId, setPackageId] = useState<string | null>(params.get('package'));
  const { becomeSeller } = useAuth();
  const { busy, run } = useAction();

  const [packages, setPackages] = useState<Pkg[] | null>(null);
  /** 1 to 4 are the details, 5 is how to pay, 6 is the finished screen. */
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [method, setMethod] = useState<'BANK' | 'ONLINE'>('BANK');
  const [bank, setBank] = useState<Bank>(null);
  const [problem, setProblem] = useState('');
  /** True when the account was made but asking for the package did not go through. */
  const [planFailed, setPlanFailed] = useState(false);

  // Everything the three steps ask. Names match the seller profile fields on the server.
  const [f, setF] = useState<Record<string, any>>({ country: 'Turkey' });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const yes = (k: string, v: boolean) => setF({ ...f, [k]: v });

  useEffect(() => { api<Pkg[]>('/api/store/packages').then(setPackages).catch(() => setPackages([])); }, []);

  const chosen = packages?.find((p) => p.id === packageId) ?? null;

  /**
   * What each step needs, as a message per field. The Next button stays enabled: pressing it with something
   * missing marks every field that is wrong instead of leaving the visitor to guess which one it was.
   */
  const [shown, setShown] = useState(false);
  const blank = (k: string) => !(typeof f[k] === 'boolean' || (typeof f[k] === 'string' && f[k].trim() !== ''));
  const faults = (step: number): Record<string, string> => {
    const e: Record<string, string> = {};
    const need = (k: string, label: string) => { if (blank(k)) e[k] = `${label} is needed.`; };
    if (step === 1) {
      need('brandName', 'Store name'); need('contactFirstName', 'First name'); need('contactLastName', 'Last name');
      need('idNumber', 'I.C. / Passport no.'); need('contactPhone', 'Phone');
    }
    if (step === 2) {
      need('legalName', 'Company legal name'); need('companyAddress', 'Company address'); need('country', 'Country');
      need('city', 'City'); need('postcode', 'Postcode'); need('bankName', 'Bank name');
      need('bankAccountName', 'Account owner name'); need('bankAccountNumber', 'Account number');
      if (typeof f.womanOwned !== 'boolean') e.womanOwned = 'Answer yes or no.';
      if (typeof f.localOwned !== 'boolean') e.localOwned = 'Answer yes or no.';
    }
    if (step === 3) {
      need('cartSystem', 'The shopping system you use now');
      // "Other" is only an answer once they say which one.
      if (f.cartSystem === 'Other' && blank('cartSystemOther')) e.cartSystemOther = 'Tell us which system you use.';
      if (typeof f.stockedLocally !== 'boolean') e.stockedLocally = 'Answer yes or no.';
      if (!blank('techContactEmail') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(f.techContactEmail).trim())) e.techContactEmail = 'That does not look like an email address.';
    }
    return e;
  };
  /** Mistakes the server found, keyed the same way, so they land on the field they belong to. */
  const [serverFault, setServerFault] = useState<Record<string, string>>({});
  const bad = { ...(shown ? faults(step) : {}), ...serverFault };

  /** Creates the account with everything typed, asks for the chosen package, then reads the bank details to show. */
  const submit = () =>
    run(async () => {
      setProblem(''); setServerFault({});
      const { brandName, contactFirstName, contactLastName, contactPhone, ...rest } = f;
      // Blank answers are left out, and a website typed without http(s) gets it added, so the server does not reject them.
      const profile: Record<string, unknown> = Object.fromEntries(
        Object.entries(rest).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v !== ''),
      );
      if (typeof profile.storeUrl === 'string' && !/^https?:\/\//i.test(profile.storeUrl)) profile.storeUrl = `https://${profile.storeUrl}`;
      try {
        await becomeSeller(brandName.trim(), {
          contactFirstName: contactFirstName.trim(), contactLastName: contactLastName.trim(), contactPhone: contactPhone.trim(),
          profile: { ...profile, contactEmail: account.email },
        });
      } catch (e: any) {
        const msg = e.message || 'We could not create the account';
        setProblem(msg);
        throw e;
      }
      // Now signed in as a seller, so these two need no extra sign-in step.
      if (chosen && !chosen.isContactUs) {
        await api('/api/subscriptions', { body: { packageId: chosen.id } }).catch(() => setPlanFailed(true));
      }
      setBank(await api<Bank>('/api/payment-instruction').catch(() => null));
      setStep(5);
    });

  if (step === 5) return <Done chosen={chosen} bank={bank} method={method} planFailed={planFailed} />;

  const next = (to: 2 | 3 | 4) => () => {
    if (Object.keys({ ...faults(step), ...serverFault }).length) { setShown(true); return; }
    setProblem(''); setShown(false); setServerFault({}); setStep(to); window.scrollTo({ top: 0 });
  };
  const back = (to: 1 | 2 | 3) => () => { setShown(false); setStep(to); window.scrollTo({ top: 0 }); };
  const T = (k: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className={`input ${bad[k] ? 'input-bad' : ''}`} aria-invalid={!!bad[k]} value={f[k] ?? ''} onChange={set(k)} {...props} />
  );
  const P = (k: string, options: string[]) => (
    <select className={`input ${bad[k] ? 'input-bad' : ''}`} value={f[k] ?? ''} onChange={set(k)}><option value="">Choose…</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
  );
  const YN = (k: string) => (
    <div className="flex gap-5 py-2 text-sm">
      {([[true, 'Yes'], [false, 'No']] as const).map(([v, label]) => (
        <label key={label} className="flex items-center gap-2"><input type="radio" name={k} checked={f[k] === v} onChange={() => yes(k, v)} /> {label}</label>
      ))}
    </div>
  );
  const nav = (backTo: 1 | 2 | 3 | null, nextTo: 2 | 3 | 4, label = 'Next') => (
    <>
      <Problems list={Object.values(bad)} />
      <div className="mt-6 flex gap-2">
        {backTo && <button className="btn-secondary" onClick={back(backTo)}>Back</button>}
        <button className="btn-primary" onClick={next(nextTo)}>{label}</button>
      </div>
    </>
  );
  const err = problem && <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{problem}</p>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-8">
      <Link href="/become-a-seller" className="text-sm text-brand hover:underline">&larr; Back to packages</Link>
      <h1 className="mt-3 text-2xl font-bold text-slate-900 md:text-3xl">
        {chosen ? <>You are applying for the {chosen.name} plan</> : 'Open your seller account'}
      </h1>
      <Steps step={step} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="card p-6">
          {step === 1 && (
            <>
              <h2 className="text-lg font-semibold text-slate-900">Individual information</h2>
              <p className="mt-1 text-sm text-slate-600">Who is opening the account. Fields marked * are needed.</p>
              {err}
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <L label="Store name *" hint="What shoppers will see" error={bad.brandName} full>{T('brandName', { placeholder: 'Nur Beauty' })}</L>
                <L label="Store owner first name *" error={bad.contactFirstName}>{T('contactFirstName')}</L>
                <L label="Store owner last name *" error={bad.contactLastName}>{T('contactLastName')}</L>
                <L label="I.C. / Passport no. *" error={bad.idNumber} full>{T('idNumber')}</L>
                <L label="Email" hint="Your account email. You sign in with it and your usual password"><input className="input bg-slate-50" value={account.email} readOnly /></L>
                <L label="Phone *" error={bad.contactPhone}>{T('contactPhone', { placeholder: '012-345 6789' })}</L>
              </div>
              {nav(null, 2)}
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-lg font-semibold text-slate-900">Store company information</h2>
              <p className="mt-1 text-sm text-slate-600">The company behind the store, and the bank account we pay your sales into.</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <L label="Company legal name *" error={bad.legalName}>{T('legalName')}</L>
                <L label="SST registration no.">{T('sstNumber')}</L>
                <L label="Type of seller">{P('sellerType', PROFILE_OPTIONS.sellerTypes)}</L><div />
                <L label="Company address *" error={bad.companyAddress} full><textarea className={`input min-h-[72px] ${bad.companyAddress ? 'input-bad' : ''}`} value={f.companyAddress ?? ''} onChange={set('companyAddress')} /></L>
                <L label="Country *" error={bad.country}>{P('country', PROFILE_OPTIONS.countries)}</L>
                <L label="State / province">{f.country === 'Turkey' ? P('state', PROFILE_OPTIONS.states) : T('state')}</L>
                <L label="City *" error={bad.city}>{T('city')}</L>
                <L label="Postcode *" error={bad.postcode}>{T('postcode')}</L>
                <L label="Woman-owned business? *" hint="Counts as woman-owned if women hold more than 60% of shares" error={bad.womanOwned}>{YN('womanOwned')}</L>
                <L label="Turkish-owned business? *" error={bad.localOwned}>{YN('localOwned')}</L>
              </div>
              <h3 className="mt-7 border-t border-slate-200 pt-5 font-semibold text-slate-900">Bank account</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <L label="Bank name *" error={bad.bankName}>{T('bankName')}</L>
                <L label="Account owner name *" error={bad.bankAccountName}>{T('bankAccountName')}</L>
                <L label="Account number *" error={bad.bankAccountNumber}>{T('bankAccountNumber')}</L>
                <L label="Bank address"><textarea className="input min-h-[42px]" value={f.bankAddress ?? ''} onChange={set('bankAddress')} /></L>
              </div>
              {nav(1, 3)}
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="text-lg font-semibold text-slate-900">Store information</h2>
              <p className="mt-1 text-sm text-slate-600">About your shop today, and who we contact for technical matters.</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <L label="Store website">{T('storeUrl', { placeholder: 'https://' })}</L>
                <L label="Main product category">{T('productCategory')}</L>
                <L label="How many products does your store have?">{P('productCountRange', PROFILE_OPTIONS.productCounts)}</L>
                <L label="Online shopping system you use now *" error={bad.cartSystem}>
                  {P('cartSystem', PROFILE_OPTIONS.cartSystems)}
                  {f.cartSystem === 'Other' && (
                    <input className={`input mt-2 ${bad.cartSystemOther ? 'input-bad' : ''}`} autoFocus value={f.cartSystemOther ?? ''}
                      onChange={set('cartSystemOther')} placeholder="Which one do you use?" />
                  )}
                </L>
                <L label="Are your products stored in Turkey? *" error={bad.stockedLocally} full>{YN('stockedLocally')}</L>
              </div>
              <h3 className="mt-7 border-t border-slate-200 pt-5 font-semibold text-slate-900">Technical contact</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <L label="Title">{P('techContactTitle', PROFILE_OPTIONS.titles)}</L>
                <L label="Name">{T('techContactName')}</L>
                <L label="Email" error={bad.techContactEmail}>{T('techContactEmail', { type: 'email' })}</L>
                <L label="Mobile">{T('techContactMobile')}</L>
              </div>
              {nav(2, 4, 'Next: payment')}
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="text-lg font-semibold text-slate-900">How you will pay</h2>
              <p className="mt-1 text-sm text-slate-600">Nothing is charged now. We show you the details after your account is approved.</p>
              {err}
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
                <button className="btn-secondary" onClick={back(3)} disabled={busy}>Back</button>
                <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Creating your account…' : 'Create my account'}</button>
              </div>
            </>
          )}
        </div>

        <Chosen chosen={chosen} packageId={packageId} packages={packages ?? []} onPick={setPackageId} loading={packages === null} />
      </div>
    </div>
  );
}

/** The numbered circles from the design: three steps of details, then payment. */
function Steps({ step }: { step: number }) {
  const names = ['Individual Information', 'Store Company Information', 'Store Information', 'Payment'];
  return (
    <ol className="mt-6 flex items-start">
      {names.map((n, i) => {
        const done = i + 1 < step, current = i + 1 === step;
        return (
          <li key={n} className="relative flex flex-1 flex-col items-center text-center">
            {i > 0 && <span aria-hidden className={`absolute right-1/2 top-5 h-px w-full ${done || current ? 'bg-brand' : 'bg-slate-300'}`} />}
            <span className={`relative z-10 grid h-10 w-10 place-items-center rounded-full border text-lg ${current ? 'border-brand bg-brand text-white' : done ? 'border-brand bg-white text-brand' : 'border-slate-300 bg-white text-slate-600'}`}>{done ? '✓' : i + 1}</span>
            <span className={`mt-2 px-1 text-xs sm:text-sm ${current ? 'font-medium text-brand' : done ? 'text-slate-600' : 'text-slate-500'}`}>{n}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The package the seller picked, shown alongside the form so they can see what they are signing up to. */
function Chosen({ chosen, packageId, packages, onPick, loading }: { chosen: Pkg | null; packageId: string | null; packages: Pkg[]; onPick: (id: string | null) => void; loading: boolean }) {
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
          <ul className="mt-3 space-y-2">
            {packages.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onPick(p.id)} className="w-full rounded border border-slate-200 p-3 text-left text-sm hover:border-brand">
                  <span className="font-semibold text-slate-900">{p.name}</span>
                  <span className="ml-2 text-slate-600">{p.isContactUs ? "Let's talk" : `${money(p.priceMinor, p.currency)}${p.per ? ` ${p.per}` : ''}`}</span>
                </button>
              </li>
            ))}
          </ul>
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
          <button type="button" onClick={() => onPick(null)} className="mt-4 block text-sm text-brand hover:underline">Change package</button>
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
        <h1 className="text-2xl font-bold text-slate-900">Your account is open and is waiting for approval</h1>
        <p className="mt-2 text-slate-600">
          You are signed in. {chosen && !chosen.isContactUs ? <>We have noted that you want the <strong>{chosen.name}</strong> package.</> : null}
        </p>

        {planFailed && (
          <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Your account is open and is waiting for approval, but we could not record the package you picked. Please choose it again under Plan in your seller portal.
          </p>
        )}

        <h2 className="mt-6 font-semibold text-slate-900">What happens next</h2>
        <ol className="mt-2 space-y-2 text-sm text-slate-700">
          <li><strong>1.</strong> We check the details you gave us. You can change them any time on your store profile.</li>
          <li><strong>2.</strong> We review your details. Until we approve the account you cannot add products, take orders or be paid, so there is nothing to do but wait for us.</li>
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
          <Link href="/seller/profile" className="btn-primary">Check my business details</Link>
          <Link href="/seller/plan" className="btn-secondary">Package &amp; payment</Link>
        </div>
      </div>
    </div>
  );
}

function L({ label, hint, error, full, children }: { label: string; hint?: string; error?: string; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${full ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs font-medium text-red-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}
