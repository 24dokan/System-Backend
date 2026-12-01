'use client';
import { useParams } from 'next/navigation';
import { PayoutDetail } from '@/components/accounting';
export default function Page() { const { id } = useParams<{ id: string }>(); return <PayoutDetail id={id} admin={false} />; }
