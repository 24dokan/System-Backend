'use client';
/**
 * Uploading the picture for a banner. The file goes straight to storage with a signed link, the same
 * way product photos do, so it never passes through the API. What is saved on the banner is the id.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_MB = 8;

/** The signed link for a banner picture. Staff see it before the banner is saved, so it is its own route. */
export function useBannerPicture(mediaId?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!mediaId) return;
    let gone = false;
    api<{ url: string }>(`/api/banners/media/${mediaId}/url`)
      .then((r) => { if (!gone) setUrl(r.url); })
      .catch(() => {});
    return () => { gone = true; };
  }, [mediaId]);
  return url;
}

export function BannerPicture({ mediaId, onChange }: { mediaId: string; onChange: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const url = useBannerPicture(mediaId || null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const pick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setProblem('');
    if (!ACCEPT.split(',').includes(file.type)) { setProblem('Pictures must be JPEG, PNG or WebP.'); return; }
    if (file.size > MAX_MB * 1024 * 1024) { setProblem(`That picture is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_MB} MB.`); return; }
    setBusy(true);
    try {
      const slot = await api<any>('/api/media/upload-url', { body: { filename: file.name, mimeType: file.type, sizeBytes: file.size } });
      const res = await fetch(slot.uploadUrl, { method: slot.method, headers: slot.headers, body: file });
      if (!res.ok) throw new Error(`The upload failed (${res.status}).`);
      await api(`/api/media/${slot.id}/confirm`, { method: 'POST' });
      onChange(slot.id);
    } catch (e: any) {
      setProblem(e.message || 'The upload failed.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div>
      <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files)} />
      {mediaId ? (
        <div className="flex items-start gap-3">
          <div className="h-20 w-36 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-100">
            {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <div className="h-full w-full animate-pulse" />}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>Replace</button>
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => onChange('')}>Remove</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Uploading…' : 'Upload a picture'}
        </button>
      )}
      {problem && <p className="mt-1 text-xs font-medium text-red-700">{problem}</p>}
    </div>
  );
}
