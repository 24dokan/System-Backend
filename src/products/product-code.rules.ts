/**
 * Product codes, and the picture file names that point at them.
 *
 * A product code is what a seller (or the importer) calls a product: "P0001", "TSHIRT-1". It is unique among
 * one seller's products. Pictures are matched to products by putting the code in the file name:
 *
 *     imageName_productCode_position.jpg      for example   front-view_TSHIRT-1_1.jpg
 *
 * The code never contains an underscore, so the last two underscore-separated parts of the name are always
 * the code and the position, and everything before them is a free label.
 */

export const MAX_PICTURES_PER_PRODUCT = 10;
export const PICTURE_EXT = /\.(jpe?g|png|webp|gif)$/i;
/** Capitals, digits and hyphens; starts with a letter or digit; 2 to 30 characters. Matched without regard to case. */
const CODE = /^[A-Z0-9][A-Z0-9-]{1,29}$/;

/** How codes are stored and compared: trimmed and in capitals, so "tshirt-1" and "TSHIRT-1" are the same product. */
export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidCode(raw: string): boolean {
  return CODE.test(normalizeCode(raw));
}

export const CODE_RULE = 'Use 2 to 30 letters, digits or hyphens. No spaces and no underscores, because the underscore separates the parts of a picture file name.';

/** The next free automatic code: P0001, P0002, ... one past the highest "P" number the seller already has. */
export function nextCode(existing: Iterable<string>): string {
  let max = 0;
  for (const c of existing) {
    const m = /^P(\d{1,9})$/.exec(c);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `P${String(max + 1).padStart(4, '0')}`;
}

export type PictureName =
  | { ok: true; imageName: string; code: string; position: number }
  | { ok: false; problem: string };

/** Reads "imageName_productCode_position.ext". Folders in front of the name are ignored. */
export function parsePictureName(filename: string): PictureName {
  const file = filename.split(/[\\/]/).pop()!.trim();
  if (!PICTURE_EXT.test(file)) return { ok: false, problem: 'Not a picture. Use jpg, png, webp or gif.' };
  const stem = file.replace(PICTURE_EXT, '');
  const parts = stem.split('_');
  if (parts.length < 3) return { ok: false, problem: 'Name it imageName_productCode_position, for example front-view_P0001_1.jpg' };

  const posText = parts[parts.length - 1].trim();
  if (!/^\d{1,2}$/.test(posText) || Number(posText) < 1 || Number(posText) > MAX_PICTURES_PER_PRODUCT) {
    return { ok: false, problem: `The last part must be the picture's position, 1 to ${MAX_PICTURES_PER_PRODUCT}` };
  }
  const code = normalizeCode(parts[parts.length - 2]);
  if (!CODE.test(code)) return { ok: false, problem: `"${parts[parts.length - 2]}" is not a product code. ${CODE_RULE}` };
  const imageName = parts.slice(0, -2).join('_').trim();
  if (!imageName) return { ok: false, problem: 'Put a name in front of the product code, for example front-view_P0001_1.jpg' };
  return { ok: true, imageName, code, position: Number(posText) };
}

export interface NamedFile { key: string; filename: string }
export interface FileVerdict {
  key: string;
  filename: string;
  code?: string;
  position?: number;
  problem?: string;
}

/**
 * Judges a batch of file names against each other. Every file that cannot be used gets a reason.
 * Two files that claim the same position of the same product are both refused, because there is no telling which was meant.
 */
export function judgeNames(files: NamedFile[]): FileVerdict[] {
  const out: FileVerdict[] = files.map((f) => {
    const p = parsePictureName(f.filename);
    return p.ok ? { key: f.key, filename: f.filename, code: p.code, position: p.position } : { key: f.key, filename: f.filename, problem: p.problem };
  });
  const seen = new Map<string, FileVerdict[]>();
  for (const v of out) {
    if (v.problem) continue;
    const k = `${v.code}#${v.position}`;
    seen.set(k, [...(seen.get(k) ?? []), v]);
  }
  for (const group of seen.values()) {
    if (group.length > 1) {
      for (const v of group) v.problem = `${group.length} files are numbered ${v.position} for ${v.code}. Keep one, or give them different numbers.`;
    }
  }
  return out;
}

/**
 * Puts new pictures into a product's gallery. A picture numbered N takes slot N: it replaces what is there, and
 * pictures beyond the end are added after it, in number order. Slots that are not mentioned stay as they are.
 * Returns null when the gallery would grow past the allowed number.
 */
export function mergeGallery(
  existing: string[],
  incoming: { position: number; mediaId: string }[],
  max = MAX_PICTURES_PER_PRODUCT,
): { gallery: string[]; replaced: string[] } | null {
  const gallery = [...existing];
  const replaced: string[] = [];
  const sorted = [...incoming].sort((a, b) => a.position - b.position);
  for (const pic of sorted) {
    if (pic.position <= existing.length) {
      replaced.push(gallery[pic.position - 1]);
      gallery[pic.position - 1] = pic.mediaId;
    }
  }
  for (const pic of sorted) if (pic.position > existing.length) gallery.push(pic.mediaId);
  // A gallery that was already over the limit may keep its length, but nothing is added to it.
  return gallery.length > Math.max(max, existing.length) ? null : { gallery, replaced };
}
