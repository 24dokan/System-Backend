'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Spinner, StatusBadge, useAction, useLoad } from '@/components/ui';
import SeoCard from '@/components/SeoCard';
import { TeamView } from '@/components/TeamCard';
import { useAuth } from '@/lib/auth';

const yn = (v: any) => (v === true ? 'Yes' : v === false ? 'No' : '—');
const SECTIONS: [string, [string, string, boolean?][]][] = [
  ['Contact person', [['contactFirstName', 'First name'], ['contactLastName', 'Last name'], ['idNumber', 'I.C. / Passport no.'], ['contactEmail', 'Email'], ['contactPhone', 'Phone']]],
  ['Company', [['legalName', 'Legal name'], ['sstNumber', 'SST no.'], ['sellerType', 'Type of seller'], ['companyAddress', 'Address'], ['city', 'City'], ['state', 'State'], ['postcode', 'Postcode'], ['country', 'Country'], ['womanOwned', 'Woman-owned', true], ['malaysianOwned', 'Malaysian-owned', true]]],
  ['Bank account', [['bankName', 'Bank'], ['bankAccountName', 'Account owner'], ['bankAccountNumber', 'Account number'], ['bankAddress', 'Bank address']]],
  ['Store', [['storeUrl', 'Website'], ['productCategory', 'Main category'], ['productCountRange', 'Products'], ['cartSystem', 'Shopping system now'], ['stockedInMalaysia', 'Stored in Malaysia', true]]],
  ['Technical contact', [['techContactTitle', 'Title'], ['techContactName', 'Name'], ['techContactEmail', 'Email'], ['techContactMobile', 'Mobile']]],
  ['E-invoicing', [['tinNumber', 'TIN'], ['einvoiceContactName', 'Contact person'], ['einvoiceEmail', 'Email']]],
];

export default function SellerProfileView() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const { busy, run } = useAction();
  const [declining, setDeclining] = useState(false);
  const { data, loading, error, reload } = useLoad<any>(() => api(`/api/sellers/${id}/profile`), [id]);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <p className="text-red-600">{error || 'Not found'}</p>;
  const p = data.profile;
  const status = data.seller.status;
  const approve = async () => { if (await run(() => api(`/api/sellers/${id}/approve`, { method: 'POST' }), 'Seller approved')) reload(); };
  return (
    <>
      <PageHeader title={data.seller.name} subtitle="Store profile" actions={<>
        <StatusBadge status={status} />
        {can('sellers.approve') && status !== 'APPROVED' && <button className="btn-primary" disabled={busy} onClick={approve}>Approve this seller</button>}
        {can('sellers.suspend') && status !== 'SUSPENDED' && <button className="btn-secondary" disabled={busy} onClick={() => setDeclining(true)}>{status === 'PENDING' ? 'Decline' : 'Suspend'}</button>}
        {can('accounting.view') && <Link className="btn-secondary" href={`/admin/accounting/${id}`}>Payments</Link>}
        <Link className="btn-secondary" href="/admin/sellers">Back</Link>
      </>} />

      {status === 'PENDING' && (
        <div className="mb-5 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>Waiting for your decision.</b> Until this account is approved the seller cannot add products, take orders or be paid.
          {!data.complete && <> Their profile is still missing: {data.missing.join(', ')}.</>}
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-2">
        {data.complete ? <Badge tone="green">Profile complete</Badge> : <Badge tone="amber">Profile incomplete: {data.missing.length} required fields missing</Badge>}
        {data.sensitiveHidden && <Badge tone="blue">ID and bank account numbers are hidden for your role</Badge>}
      </div>
      <div className="space-y-5">
        {SECTIONS.map(([title, rows]) => (
          <Card key={title} title={title}>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {rows.map(([k, label, bool]) => (
                <div key={k}><dt className="text-xs text-slate-500">{label}</dt><dd className="text-sm">{bool ? yn(p[k]) : p[k] || '—'}</dd></div>
              ))}
            </dl>
          </Card>
        ))}
        <TeamView admin sellerId={id} />
        {can('seo.manage') && <SeoCard path={`/api/seo/sellers/${id}`} />}
      </div>

      {declining && (
        <DeclineHere seller={data.seller} onClose={() => setDeclining(false)} onDone={() => { setDeclining(false); reload(); }} />
      )}
    </>
  );
}

function DeclineHere({ seller, onClose, onDone }: { seller: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reason, setReason] = useState('');
  const word = seller.status === 'PENDING' ? 'Decline' : 'Suspend';
  return (
    <Modal title={`${word} ${seller.name}`} onClose={onClose}>
      <Field label="Reason (shown to the seller)" hint="Say what they need to change so they can fix it.">
        <textarea className="input min-h-[90px]" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-danger" disabled={busy || reason.trim().length < 3}
          onClick={async () => { if (await run(() => api(`/api/sellers/${seller.id}/suspend`, { method: 'POST', body: { reason } }), word === 'Decline' ? 'Declined' : 'Suspended')) onDone(); }}>{word}</button>
      </div>
    </Modal>
  );
}
