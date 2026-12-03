'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import CampaignView from '@/components/CampaignView';
import { Spinner, useLoad } from '@/components/ui';
import { storeApi } from '@/lib/store';

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const c = useLoad<any>(() => storeApi(`campaigns/${id}`), [id]);
  if (c.loading && !c.data) return <Spinner />;
  if (!c.data) return <div className="py-16 text-center text-slate-500"><p>{c.error || 'Campaign not found.'}</p><Link href="/campaigns" className="btn-secondary mt-4">All campaigns</Link></div>;
  return <CampaignView c={c.data} />;
}
