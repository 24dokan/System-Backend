import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nextCode } from './product-code.rules';

type Db = { product: { findMany: (args: Prisma.ProductFindManyArgs) => Promise<{ code?: string }[]> } };

/** The next automatic code (P0001, P0002, ...) that none of this seller's products uses yet. */
export async function freeCode(db: Db, sellerId: string): Promise<string> {
  const rows = await db.product.findMany({ where: { sellerId }, select: { code: true } });
  return nextCode(rows.map((r) => r.code!));
}

export async function codeTaken(db: Db, sellerId: string, code: string, exceptId?: string): Promise<boolean> {
  const rows = await db.product.findMany({ where: { sellerId, code, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true }, take: 1 });
  return rows.length > 0;
}

export const codeTakenMessage = (code: string) => `You already have a product with the code ${code}. Codes must be different for each product.`;
export const codeTakenError = (code: string) => new ConflictException(codeTakenMessage(code));
