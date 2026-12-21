'use client';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Card, Field, useAction } from '@/components/ui';
import Thumb from '@/components/Thumb';
import { withBase } from '@/lib/base';
import { ImageEditor, SHAPES } from '@/components/ImageEditor';

async function uploadImage(file: File): Promise<string> {
  const slot = await api<any>('/api/media/upload-url', { body: { filename: file.name, mimeType: file.type, sizeBytes: file.size } });
  const res = await fetch(slot.uploadUrl, { method: slot.method, headers: slot.headers, body: file });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  await api(`/api/media/${slot.id}/confirm`, { method: 'POST' });
  return slot.id;
}

function ImageSlot({ label, hint, mediaId, wide, onPicked }: { label: string; hint: string; mediaId?: string | null; wide?: boolean; onPicked: (id: string) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<File | null>(null);
  const send = async (f: File) => { setEditing(null); await run(async () => onPicked(await uploadImage(f))); };
  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-3">
        <Thumb mediaId={mediaId} size={wide ? 96 : 72} className={wide ? '!w-48' : ''} />
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (input.current) input.current.value = '';
          if (f) setEditing(f);
        }} />
        {editing && <ImageEditor file={editing} title={`Fit the ${label.toLowerCase()}`} shapes={wide ? SHAPES.wide : SHAPES.logo} onDone={send} onSkip={() => send(editing)} onCancel={() => setEditing(null)} />}
        <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : mediaId ? 'Change picture' : 'Upload picture'}</button>
      </div>
    </Field>
  );
}

/** What shoppers see on the public page of the store: a banner, the logo and a few lines about the store. */
export default function StorePageCard({ seller, onSaved }: { seller: any; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [about, setAbout] = useState<string>(seller.about ?? '');
  const patch = (body: object, msg?: string) => run(() => api('/api/sellers/me', { method: 'PATCH', body }), msg);
  return (
    <Card title="Your public store page" actions={seller.status === 'APPROVED' && <a className="btn-secondary btn-sm" href={withBase(`/stores/${seller.slug}`)} target="_blank" rel="noreferrer">View my store page</a>}>
      <div className="grid gap-4 p-4 sm:grid-cols-2">
        <ImageSlot label="Banner picture" hint="A wide picture across the top. About 1600 x 400 pixels works well." wide mediaId={seller.bannerMediaId} onPicked={async (id) => { if (await patch({ bannerMediaId: id }, 'Banner saved') !== undefined) onSaved(); }} />
        <ImageSlot label="Logo" hint="Square, at least 200 x 200 pixels." mediaId={seller.logoMediaId} onPicked={async (id) => { if (await patch({ logoMediaId: id }, 'Logo saved') !== undefined) onSaved(); }} />
        <div className="sm:col-span-2">
          <Field label="About your store" hint="A few lines for shoppers: what you sell and what makes you different. Plain text, up to 1000 characters."><textarea className="input" rows={4} maxLength={1000} value={about} onChange={(e) => setAbout(e.target.value)} /></Field>
          <button className="btn-primary mt-2" disabled={busy || about === (seller.about ?? '')} onClick={async () => { if (await patch({ about }, 'Saved') !== undefined) onSaved(); }}>Save text</button>
        </div>
      </div>
    </Card>
  );
}
