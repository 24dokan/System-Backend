import { PrismaService } from '../prisma/prisma.service';
import { ALL_SELLER_KEYS } from './seller-permissions';

/** What this seller login may do, read fresh from the database so a change by the owner works at once. */
export async function loadSellerAccess(prisma: PrismaService, userId: string): Promise<{ active: boolean; isOwner: boolean; permissions: string[] }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true, sellerId: true, sellerPermissions: true, role: true } });
  if (!u || u.role !== 'SELLER' || !u.sellerId) return { active: !!u?.isActive, isOwner: false, permissions: [] };
  // The owner is the oldest login of the store.
  const owner = await prisma.user.findFirst({ where: { sellerId: u.sellerId, role: 'SELLER' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } });
  const isOwner = owner?.id === userId;
  return { active: u.isActive, isOwner, permissions: isOwner ? [...ALL_SELLER_KEYS] : u.sellerPermissions };
}
