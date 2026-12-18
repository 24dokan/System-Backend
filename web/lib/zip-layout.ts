import { MAX_PICTURES_PER_PRODUCT, extOf, isPicture } from '@/lib/pictures';

/**
 * How a bulk-import zip is laid out:
 *
 *   products.csv
 *   pictures/
 *     <product name exactly as in the CSV>/
 *       front_P0001_1.jpg
 *       back_P0001_2.jpg
 */
export interface ZipPlan {
  csv?: string;
  problem?: string;
  /** Folder name (as written) to the picture paths in it. */
  folders: Map<string, string[]>;
  /** Pictures directly in the pictures folder, matched the old way by the code in their file name. */
  loose: string[];
  /** Files that are not pictures, or are in the wrong place, and are left out. */
  ignored: number;
}

const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i;

export function planZip(allPaths: string[]): ZipPlan {
  let paths = allPaths.filter((p) => !JUNK.test(p));
  // A zip made by right-clicking a folder wraps everything in that folder. Look inside it.
  const firsts = new Set(paths.map((p) => p.split('/')[0]));
  const hasRootFile = paths.some((p) => !p.includes('/'));
  if (!hasRootFile && firsts.size === 1) paths = paths.map((p) => p.slice(p.indexOf('/') + 1));

  const plan: ZipPlan = { folders: new Map(), loose: [], ignored: allPaths.length - paths.length };
  const csvs = paths.filter((p) => !p.includes('/') && /\.csv$/i.test(p));
  if (csvs.length === 0) plan.problem = 'No CSV file found. Put the CSV next to the pictures folder, not inside another folder.';
  else if (csvs.length > 1) plan.problem = `Found ${csvs.length} CSV files at the top. Keep only one.`;
  else plan.csv = csvs[0];

  for (const p of paths) {
    if (p === plan.csv) continue;
    const parts = p.split('/');
    if (parts[0].toLowerCase() !== 'pictures' || parts.length < 2 || !isPicture(p)) { plan.ignored++; continue; }
    if (parts.length === 2) plan.loose.push(p);
    else {
      const folder = parts[1];
      plan.folders.set(folder, [...(plan.folders.get(folder) ?? []), p]);
    }
  }
  return plan;
}

/** Product names and folder names are compared without capitals, extra spaces, or the characters a folder cannot hold. */
export const normName = (s: string) =>
  s.normalize('NFKC').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').toLowerCase();

export type FolderFile = { ok: true; filename: string; position: number } | { ok: false; problem: string };

/**
 * Reads a picture inside a product's folder. The folder says which product it is, so the file name only needs to
 * end with the picture's position: front_P0001_1.jpg, front_1.jpg. The product code in the name is replaced by
 * the real one, so a wrong or missing code does no harm.
 */
export function folderFile(path: string, code: string): FolderFile {
  const file = path.split('/').pop()!;
  const ext = extOf(file);
  const parts = file.slice(0, file.length - ext.length - 1).split('_').map((s) => s.trim());
  const pos = parts.length >= 2 ? parts[parts.length - 1] : '';
  if (!/^\d{1,2}$/.test(pos) || Number(pos) < 1 || Number(pos) > MAX_PICTURES_PER_PRODUCT) {
    return { ok: false, problem: `The file name must end with the picture's position, 1 to ${MAX_PICTURES_PER_PRODUCT}. For example front_${code}_1.jpg` };
  }
  let label = parts.slice(0, -1);
  if (label.length >= 2 && label[label.length - 1].toUpperCase() === code.toUpperCase()) label = label.slice(0, -1);
  const name = label.join('_').replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').replace(/_+/g, '-') || 'image';
  return { ok: true, filename: `${name}_${code}_${Number(pos)}.${ext}`, position: Number(pos) };
}
