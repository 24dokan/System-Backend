/**
 * Looks at the first bytes of an uploaded file to see what it really is.
 *
 * The browser tells us the type when it asks for an upload link, but anyone can write anything there.
 * Checking the bytes means a file that calls itself a PNG really is a picture, so the server is not
 * handing out links to whatever someone felt like uploading.
 */
export type ImageKind = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';

/** How many bytes are needed to tell. WebP needs the most: "RIFF" + size + "WEBP". */
export const SNIFF_BYTES = 16;

/** Returns the real type, or null when the bytes are not a picture we accept. */
export function sniffImage(head: Buffer | Uint8Array): ImageKind | null {
  const b = Buffer.from(head);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 6 && (b.subarray(0, 6).toString('latin1') === 'GIF87a' || b.subarray(0, 6).toString('latin1') === 'GIF89a')) return 'image/gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Checks the bytes against what the uploader said. Returns a message for the person, or null when it is fine.
 * JPEG is allowed under either of its two names.
 */
export function uploadBytesProblem(declaredMimeType: string, head: Buffer | Uint8Array): string | null {
  const real = sniffImage(head);
  if (!real) return 'That file is not a JPEG, PNG, GIF or WebP picture. Please upload a picture.';
  const declared = declaredMimeType === 'image/jpg' ? 'image/jpeg' : declaredMimeType;
  if (real !== declared) return `That file is a ${real.replace('image/', '').toUpperCase()}, not a ${declared.replace('image/', '').toUpperCase()}. Please upload it again with the right type.`;
  return null;
}
