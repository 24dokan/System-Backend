import { api } from '@/lib/api';

export const PICTURE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024;
export const MAX_PICTURES_PER_PRODUCT = 10;
export const extOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';
export const isPicture = (name: string) => !!PICTURE_TYPES[extOf(name)];

/** Sends pictures three at a time: reserve a slot, upload straight to storage, confirm. Returns the ids that made it. */
export async function sendPictures(files: File[], onProgress: (done: number) => void) {
  const ids: string[] = [];
  const failed: { name: string; why: string }[] = [];
  let next = 0, done = 0;
  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      try {
        const slot = await api<any>('/api/media/upload-url', { body: { filename: file.name, mimeType: PICTURE_TYPES[extOf(file.name)], sizeBytes: file.size } });
        const res = await fetch(slot.uploadUrl, { method: slot.method, headers: slot.headers, body: file });
        if (!res.ok) throw new Error(`the upload failed (${res.status})`);
        await api(`/api/media/${slot.id}/confirm`, { method: 'POST' });
        ids.push(slot.id);
      } catch (e: any) {
        failed.push({ name: file.name, why: e.message || 'the upload failed' });
      }
      onProgress(++done);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { ids, failed };
}
