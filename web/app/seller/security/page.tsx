'use client';
import { PageHeader } from '@/components/ui';
import { PasswordCard, TwoFactorCard } from '@/components/security';

export default function SellerSecurityPage() {
  return (
    <>
      <PageHeader title="Your sign-in" subtitle="Your password and two-step login. These settings are for your own account only." />
      <div className="grid gap-5 lg:grid-cols-2">
        <TwoFactorCard />
        <PasswordCard />
      </div>
    </>
  );
}
