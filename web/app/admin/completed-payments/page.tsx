'use client';
import { PayoutList } from '@/components/accounting';
export default function Page() { return <PayoutList admin fixedStatus="PAID" title="Completed payments" subtitle="Payouts that have been paid to sellers." />; }
