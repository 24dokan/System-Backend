/** Rules for a seller's own staff logins. */
export const MAX_TEAM = 20;

/** The owner is the person who registered the store: the oldest login of that seller. */
export function ownerOf<T extends { id: string; createdAt: Date }>(users: T[]): T | undefined {
  return [...users].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))[0];
}
