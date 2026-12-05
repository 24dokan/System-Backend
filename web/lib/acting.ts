// "Working as a seller": an administrator who opens a seller's portal to add products, orders or stock for them.
// Kept in this tab only (sessionStorage), so closing the tab or logging out ends it.
const KEY = 'sb_acting_seller';
export type Acting = { id: string; name: string };

export function getActing(): Acting | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return v && typeof v.id === 'string' && typeof v.name === 'string' ? v : null;
  } catch { return null; }
}
export function setActing(a: Acting | null) {
  try { a ? sessionStorage.setItem(KEY, JSON.stringify(a)) : sessionStorage.removeItem(KEY); } catch {}
}
