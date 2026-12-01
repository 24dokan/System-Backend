'use client';
import { PageHeader } from '@/components/ui';
import { TeamView } from '@/components/TeamCard';
export default function Team() {
  return (<><PageHeader title="Team logins" subtitle="Let staff sign in to your store. Everyone sees the same products, orders and stock." /><TeamView /></>);
}
