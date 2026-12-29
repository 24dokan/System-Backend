'use client';
import { PoweredBy } from '@/components/PoweredBy';
import { CurrencySwitch, CurrencyView, Repaint } from '@/components/currency';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Acting, getActing, setActing } from '@/lib/acting';
import { useAuth } from '@/lib/auth';
import { withBase } from '@/lib/base';
import { Spinner, useAction } from './ui';

type Item = { href: string; label: string; perm?: string; /** Seller team logins: the tick the owner must have given. */ sperm?: string };
type Group = { title?: string; items: Item[] };

const SELLER_NAV: Group[] = [
  { items: [{ href: '/seller', label: 'Dashboard' }] },
  { title: 'Account', items: [{ href: '/seller/profile', label: 'Store profile' }, { href: '/seller/plan', label: 'Package & payment' }, { href: '/seller/security', label: 'Your sign-in' }, { href: '/seller/team', label: 'Team logins' }, { href: '/seller/notifications', label: 'Notifications' }] },
  { title: 'Products', items: [{ href: '/seller/products', label: 'My products', sperm: 'products.view' }, { href: '/seller/pictures', label: 'Bulk pictures', sperm: 'products.edit' }, { href: '/seller/promotions', label: 'Promotions', sperm: 'promotions.view' }, { href: '/seller/import', label: 'Import / export', sperm: 'products.edit' }, { href: '/seller/shopify', label: 'Import from Shopify', sperm: 'products.edit' }] },
  { title: 'Orders & stock', items: [{ href: '/seller/orders', label: 'My orders', sperm: 'orders.view' }, { href: '/seller/stock', label: 'My stock', sperm: 'stock.view' }] },
  { title: 'Money', items: [{ href: '/seller/earnings', label: 'Earnings & payouts', sperm: 'earnings.view' }, { href: '/seller/commission', label: 'Commission per order', sperm: 'earnings.view' }, { href: '/seller/reports', label: 'Sales report', sperm: 'reports.view' }] },
];
const ADMIN_NAV: Group[] = [
  { items: [{ href: '/admin', label: 'Dashboard' }] },
  { title: 'Vendors', items: [{ href: '/admin/sellers', label: 'Sellers', perm: 'sellers.view' }, { href: '/admin/payments', label: 'Subscriptions & payments', perm: 'payments.view' }] },
  { title: 'Products', items: [
    { href: '/admin/products', label: 'All products', perm: 'products.view' }, { href: '/admin/products/new', label: 'Add a product', perm: 'products.manage' }, { href: '/admin/queue', label: 'Review queue', perm: 'products.review' },
    { href: '/admin/categories', label: 'Categories', perm: 'categories.manage' }, { href: '/admin/features', label: 'Features', perm: 'features.manage' },
    { href: '/admin/options', label: 'Option library', perm: 'options.manage' }, { href: '/admin/promotions', label: 'Promotions', perm: 'promotions.review' },
  ] },
  { title: 'Customers', items: [
    { href: '/admin/customers', label: 'Customers', perm: 'customers.view' }, { href: '/admin/customer-groups', label: 'Customer groups', perm: 'customers.view' },
    { href: '/admin/abandoned-carts', label: 'Abandoned carts', perm: 'customers.view' },
  ] },
  { title: 'Marketing', items: [
    { href: '/admin/banners', label: 'Banners', perm: 'marketing.view' }, { href: '/admin/filters', label: 'Filters', perm: 'marketing.view' },
    { href: '/admin/newsletters', label: 'Newsletters', perm: 'marketing.view' }, { href: '/admin/subscribers', label: 'Subscribers', perm: 'marketing.view' },
    { href: '/admin/campaigns', label: 'Campaigns', perm: 'marketing.view' }, { href: '/admin/ad-bookings', label: 'Ad bookings', perm: 'marketing.view' },
    { href: '/admin/affiliates', label: 'Affiliates', perm: 'affiliates.view' },
  ] },
  { title: 'Website', items: [
    { href: '/admin/website/pages', label: 'Pages & home layout', perm: 'website.view' }, { href: '/admin/website/widgets', label: 'Custom widgets', perm: 'website.view' },
    { href: '/admin/website/preview', label: 'Shop preview', perm: 'website.view' }, { href: '/admin/website/devkit', label: 'Dev kit', perm: 'website.view' },
  ] },
  { title: 'Orders', items: [
    { href: '/admin/orders', label: 'All orders', perm: 'orders.view' }, { href: '/admin/orders/new', label: 'Create order', perm: 'orders.manage' },
    { href: '/admin/orders/import', label: 'Bulk import', perm: 'orders.manage' }, { href: '/admin/shipments', label: 'Shipments', perm: 'orders.view' },
    { href: '/admin/returns', label: 'Returns', perm: 'returns.manage' },
  ] },
  { title: 'Inventory', items: [
    { href: '/admin/stock', label: 'Stock overview', perm: 'inventory.view' }, { href: '/admin/inbound', label: 'Inbound', perm: 'inventory.view' },
    { href: '/admin/adjustments', label: 'Adjustments', perm: 'inventory.manage' }, { href: '/admin/movements', label: 'Movements', perm: 'inventory.view' },
    { href: '/admin/low-stock', label: 'Low stock', perm: 'inventory.view' }, { href: '/admin/marketplace', label: 'Marketplace updates', perm: 'inventory.view' },
    { href: '/admin/warehouses', label: 'Warehouses', perm: 'warehouses.manage' },
  ] },
  { title: 'Accounting', items: [
    { href: '/admin/accounting', label: 'Payouts due (by lifecycle or vendor)', perm: 'accounting.view' }, { href: '/admin/settlements', label: 'Payout records', perm: 'accounting.view' },
    { href: '/admin/completed-payments', label: 'Completed payments', perm: 'accounting.view' }, { href: '/admin/commission', label: 'Commission per order', perm: 'accounting.view' },
    { href: '/admin/income', label: 'Platform income', perm: 'accounting.view' },
  ] },
  { title: 'Reports', items: [{ href: '/admin/reports', label: 'Sales reports', perm: 'reports.view' }, { href: '/admin/discrepancies', label: 'Discrepancies', perm: 'reports.view' }] },
  { title: 'Settings', items: [{ href: '/admin/packages', label: 'Packages', perm: 'packages.manage' }, { href: '/admin/bank', label: 'Bank details', perm: 'bank.manage' }, { href: '/admin/currencies', label: 'Currencies', perm: 'currency.manage' }, { href: '/admin/email', label: 'Email', perm: 'email.manage' }] },
  { title: 'Staff', items: [
    { href: '/admin/staff', label: 'Staff', perm: 'staff.manage' }, { href: '/admin/roles', label: 'Roles & permissions', perm: 'roles.manage' },
    { href: '/admin/audit', label: 'Audit log', perm: 'audit.view' }, { href: '/admin/security', label: 'Your sign-in' },
  ] },
];

/** Sidebar + top bar. Sends people to the login page, or to their own area, when they should not be here. */
export default function Shell({ role, children }: { role: 'ADMIN' | 'SELLER'; children: ReactNode }) {
  const { user, loading, logout, can } = useAuth();
  const router = useRouter();
  const path = usePathname();
  // An administrator may open the seller portal to work as a seller. The choice is kept for this tab only.
  const [acting, setActingState] = useState<Acting | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setActingState(getActing()); setReady(true); }, [path]);
  const asSeller = role === 'SELLER' && user?.role === 'ADMIN' && !!acting;

  useEffect(() => {
    if (loading || !ready) return;
    if (!user) router.replace('/login');
    else if (user.role !== role && !asSeller) router.replace(user.role === 'ADMIN' ? '/admin' : user.role === 'SELLER' ? '/seller' : '/');
  }, [user, loading, ready, role, router, asSeller]);

  const securityPath = role === 'ADMIN' ? '/admin/security' : '/seller/security';
  const mustSetUp2fa = !!user?.twoFactorRequired && path !== securityPath;
  useEffect(() => { if (mustSetUp2fa) router.replace(securityPath); }, [mustSetUp2fa, securityPath, router]);
  if (loading || !ready || !user || (user.role !== role && !asSeller) || mustSetUp2fa) return <Spinner />;
  const allNav = role === 'ADMIN' ? ADMIN_NAV : SELLER_NAV;
  // Staff only see the screens their role allows. Empty groups disappear.
  const nav = allNav.map((g) => ({ ...g, items: g.items.filter((it) => (!it.perm || can(it.perm)) && (!it.sperm || role !== 'SELLER' || !user.sellerPermissions || user.sellerPermissions.includes(it.sperm) || user.sellerPermissions.includes(it.sperm.replace('.view', '.edit')))) })).filter((g) => g.items.length);
  // The longest matching link wins, so /admin/orders/new does not also light up /admin/orders.
  const all = nav.flatMap((g) => g.items.map((i) => i.href));
  const best = all.filter((h) => path === h || (h !== '/seller' && h !== '/admin' && path.startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0];
  const active = (h: string) => h === best;

  return (
    <CurrencyView>
      <div className="min-h-screen">
        {asSeller && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900 print:hidden md:px-8">
            <span>You are working inside <b>{acting!.name}</b>&apos;s seller account. Everything you do here is done for them, and is recorded under your name.</span>
            <button className="rounded border border-amber-700 px-3 py-1 font-medium hover:bg-amber-200" onClick={() => { setActing(null); setActingState(null); router.push('/admin/sellers'); }}>Back to the back office</button>
          </div>
        )}
        <TopBar role={role} user={user} onLogout={logout} nav={nav} active={active} />
        {user.twoFactorRequired && <div className="bg-red-50 px-4 py-2 text-sm text-red-900 md:px-8">Two-step login is compulsory for your account. Turn it on below to keep working.</div>}
        {user.emailVerified === false && !asSeller && <VerifyBar email={user.email} />}
        <main className="w-full p-4 md:px-8 md:py-5"><Repaint>{children}</Repaint></main>
      </div>
    </CurrencyView>
  );
}

function TopBar({ role, user, onLogout, nav, active }: { role: 'ADMIN' | 'SELLER'; user: any; onLogout: () => void; nav: Group[]; active: (h: string) => boolean }) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(null), [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (bar.current && !bar.current.contains(e.target as Node)) setOpen(null); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const home = role === 'ADMIN' ? '/admin' : '/seller';
  const ordersPath = role === 'ADMIN' ? '/admin/orders' : '/seller/orders';
  const groups = nav.filter((g) => g.title);
  const search = (e: React.FormEvent) => { e.preventDefault(); if (q.trim()) router.push(`${ordersPath}?search=${encodeURIComponent(q.trim())}`); };

  return (
    <header ref={bar} className="sticky top-0 z-40 shadow print:hidden">
      <div className="bg-slate-900 text-white"><div className="flex h-12 w-full items-center justify-between px-4 md:px-8">
        <Link href={home} className="flex items-center gap-3 font-semibold text-white" aria-label="24Dokan">
          <span className="flex flex-col gap-0.5"><img src={withBase('/logo-light.png')} alt="24Dokan" width={112} height={24} className="h-6 w-auto" /><PoweredBy dark /></span>
          <span className="hidden text-sm font-normal opacity-80 sm:inline">{role === 'ADMIN' ? 'Back office' : 'Seller portal'}</span>
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <CurrencySwitch dark />
          {role === 'SELLER' && <Bell />}
          <span className="hidden sm:inline">{user.name || user.email}{role === 'ADMIN' ? ` · ${user.superAdmin ? 'Super admin' : user.staffRole}` : ''}</span>
          <button className="rounded border border-white/60 px-3 py-1 text-white hover:bg-white/10" onClick={onLogout}>Log out</button>
        </div>
      </div></div>
      <div className="bg-white"><nav className="grid min-h-12 w-full grid-cols-1 items-center gap-1 px-3 md:px-4 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="hidden xl:block" />
        <div className="flex flex-wrap items-center justify-center gap-1">
        <Link href={home} aria-label="Dashboard" className={`grid h-9 w-9 place-items-center rounded text-lg ${active(home) ? 'bg-brand text-white' : 'text-brand hover:bg-slate-100'}`}>⌂</Link>
        {groups.map((g, i) => {
          const hasActive = g.items.some((it) => active(it.href));
          return (
            <div key={g.title} className="relative">
              <button className={`flex h-12 items-center gap-1 px-3 text-sm font-medium ${hasActive || open === i ? 'bg-brand text-white' : 'text-brand hover:bg-slate-100'}`}
                onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                {g.title}<span className="text-[10px]">▼</span>
              </button>
              {open === i && (
                <ul className="absolute left-0 top-12 z-50 min-w-[220px] border border-slate-200 bg-white py-1 shadow-lg">
                  {g.items.map((it) => (
                    <li key={it.href}><Link href={it.href} className={`block px-4 py-2 text-sm ${active(it.href) ? 'bg-brand-soft font-medium text-brand-dark' : 'text-slate-700 hover:bg-slate-50'}`}>{it.label}</Link></li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        </div>
        <form onSubmit={search} className="flex w-full min-w-0 max-w-xs justify-self-center py-2 xl:justify-self-end xl:py-0">
          <input className="min-w-0 flex-1 rounded-l border border-slate-300 px-3 py-1.5 text-sm focus:border-brand focus:outline-none" placeholder="Search orders" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="rounded-r border border-l-0 border-slate-300 px-3 text-brand hover:bg-slate-50" aria-label="Search">⌕</button>
        </form>
      </nav></div>
    </header>
  );
}

/** The bell in the seller portal: how many things happened to the store that the seller has not read yet. */
function Bell() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => api<{ unread: number }>('/api/notifications/unread-count').then((r) => alive && setUnread(r.unread)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    const onRead = () => load();
    window.addEventListener('notifications-changed', onRead);
    return () => { alive = false; clearInterval(t); window.removeEventListener('notifications-changed', onRead); };
  }, []);
  return (
    <Link href="/seller/notifications" aria-label={unread ? `${unread} unread notifications` : 'Notifications'} title="Notifications" className="relative grid h-8 w-8 place-items-center rounded text-white hover:bg-white/10">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
      {unread > 0 && <span className="absolute -right-1 -top-1 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-white px-1 text-[11px] font-bold text-brand">{unread > 99 ? '99+' : unread}</span>}
    </Link>
  );
}

/** Shown until the person opens the link we emailed. They can still work; it is a reminder, not a lock. */
function VerifyBar({ email }: { email: string }) {
  const { busy, run } = useAction();
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-sm text-amber-900 print:hidden md:px-8">
      <span>{done ? `A new link is on its way to ${email}.` : `Please confirm your email address. We sent a link to ${email}.`}</span>
      {!done && <button className="rounded border border-amber-700 px-3 py-1 font-medium hover:bg-amber-100" disabled={busy} onClick={async () => { if (await run(() => api('/api/auth/resend-verification', { method: 'POST', body: {} }).then(() => true), 'Link sent')) setDone(true); }}>Send the link again</button>}
    </div>
  );
}
