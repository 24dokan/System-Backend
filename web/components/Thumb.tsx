'use client';
import { api } from '@/lib/api';
import { useLoad } from '@/components/ui';

/** A small square picture for a media file. The link is signed and expires, so it is fetched per file. */
export default function Thumb({ mediaId, size = 40, className = '' }: { mediaId?: string | null; size?: number; className?: string }) {
  const url = useLoad<{ url: string }>(() => (mediaId ? api(`/api/media/${mediaId}/url`) : Promise.resolve(null as any)), [mediaId]);
  const style = { width: size, height: size };
  const base = `shrink-0 rounded-md bg-slate-100 object-cover ${className}`;
  if (!mediaId || (!url.data && !url.loading)) return <div style={style} className={`${base} grid place-items-center text-[10px] text-slate-400`}>No photo</div>;
  if (!url.data) return <div style={style} className={`${base} animate-pulse`} />;
  return <img src={url.data.url} alt="" style={style} className={base} />;
}
