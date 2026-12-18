/**
 * A small reader for .zip files, run in the browser. It reads the list of files at the end of the archive and
 * unpacks one file at a time, so a large zip is never held in memory whole. Stored and deflated files are
 * supported, which covers zips made by Windows, macOS and the common tools. Encrypted and zip64 archives are not.
 */
export interface ZipEntry { path: string; size: number; read: () => Promise<Blob> }

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);

function decodeName(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('latin1').decode(bytes); }
}

export async function readZip(file: File): Promise<ZipEntry[]> {
  const tailSize = Math.min(file.size, 22 + 65535);
  const tail = new DataView(await file.slice(file.size - tailSize).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This does not look like a zip file.');
  const count = u16(tail, eocd + 10), cdSize = u32(tail, eocd + 12), cdOffset = u32(tail, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new Error('This zip is too large or uses zip64. Split it into smaller zips.');

  const cdBuf = await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer();
  const cd = new DataView(cdBuf);
  const entries: ZipEntry[] = [];
  let o = 0;
  for (let n = 0; n < count && o + 46 <= cd.byteLength; n++) {
    if (u32(cd, o) !== 0x02014b50) throw new Error('The zip file is damaged.');
    const flags = u16(cd, o + 8), method = u16(cd, o + 10), compSize = u32(cd, o + 20), size = u32(cd, o + 24);
    const nameLen = u16(cd, o + 28), extraLen = u16(cd, o + 30), commentLen = u16(cd, o + 32), local = u32(cd, o + 42);
    const path = decodeName(new Uint8Array(cdBuf, o + 46, nameLen)).replace(/\\/g, '/');
    o += 46 + nameLen + extraLen + commentLen;
    if (path.endsWith('/')) continue; // a folder
    entries.push({
      path, size,
      read: async () => {
        if (flags & 1) throw new Error('This zip is password protected.');
        const head = new DataView(await file.slice(local, local + 30).arrayBuffer());
        if (u32(head, 0) !== 0x04034b50) throw new Error('The zip file is damaged.');
        const start = local + 30 + u16(head, 26) + u16(head, 28);
        const packed = file.slice(start, start + compSize);
        if (method === 0) return packed;
        if (method !== 8) throw new Error(`"${path}" uses a compression this page cannot open. Make the zip again with normal compression.`);
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to open zips. Use a current Chrome, Edge, Firefox or Safari.');
        return new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      },
    });
  }
  return entries;
}
