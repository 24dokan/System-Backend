import { ImportExportService } from './import-export.service';
import { ParsedProduct } from './import.parser';

const prod = (over: Record<string, unknown> = {}) => ({
  id: 'p1', code: 'BX-001', name: 'Old name', description: 'Old', categoryId: 'c1', status: 'APPROVED', stockLocation: 'PLATFORM',
  options: [{ name: 'Size', position: 0, values: [{ id: 'v1', value: '30 ml' }, { id: 'v2', value: '50 ml' }] }],
  skus: [
    { id: 's1', code: 'BX-001-30', priceMinor: 100, isActive: true, values: [{ optionValueId: 'v1' }] },
    { id: 's2', code: 'BX-001-50', priceMinor: 200, isActive: true, values: [{ optionValueId: 'v2' }] },
  ],
  ...over,
});
const file = (over: Partial<ParsedProduct> = {}): ParsedProduct => ({
  key: 'BX-001', name: 'Old name', description: 'Old', categoryId: 'c1', options: [{ name: 'Size', values: ['30 ml', '50 ml'] }],
  skus: [{ priceMinor: 100, currency: 'MYR', values: ['30 ml'] }, { priceMinor: 200, currency: 'MYR', values: ['50 ml'] }], images: [], stockLocation: 'PLATFORM', rows: [2, 3], ...over,
});
function make(current: ReturnType<typeof prod>) {
  const calls = { revision: [] as any[], skuUpdates: [] as any[], productUpdates: [] as any[] };
  const prisma: any = {
    product: { findUniqueOrThrow: async () => current, update: async (a: any) => { calls.productUpdates.push(a.data); } },
    sku: { update: async (a: any) => { calls.skuUpdates.push(a); } },
    $transaction: async (fn: any) => fn(prisma),
  };
  const approval: any = { createRevision: async (_u: any, _id: string, dto: any) => { calls.revision.push(dto); } };
  const svc: any = new ImportExportService(prisma, {} as any, {} as any, {} as any, approval);
  return { run: (p: ParsedProduct) => svc.updateExisting({ id: 'u1', role: 'SELLER', sellerId: 's' }, 'p1', p), calls };
}

describe('importing over an existing product', () => {
  it('does nothing when nothing differs', async () => {
    const t = make(prod());
    const r = await t.run(file());
    expect((r as any).changes).toEqual([]);
    expect((r as any).notes).toEqual([]);
    expect(t.calls.revision).toEqual([]);
  });
  it('asks for approval of name and price changes on a live product', async () => {
    const t = make(prod());
    const r: any = await t.run(file({ name: 'New name', skus: [{ priceMinor: 150, currency: 'MYR', values: ['30 ml'] }, { priceMinor: 200, currency: 'MYR', values: ['50 ml'] }] }));
    expect(r.pendingReview).toBe(true);
    expect(r.changes).toEqual(['price of BX-001-30', 'name']);
    expect(t.calls.revision[0]).toEqual({ name: 'New name', skus: [{ skuId: 's1', priceMinor: 150, isActive: true }] });
    expect(t.calls.skuUpdates).toEqual([]);
  });
  it('changes a draft directly', async () => {
    const t = make(prod({ status: 'DRAFT' }));
    await t.run(file({ skus: [{ priceMinor: 250, currency: 'MYR', values: ['50 ml'] }, { priceMinor: 100, currency: 'MYR', values: ['30 ml'] }] }));
    expect(t.calls.revision).toEqual([]);
    expect(t.calls.skuUpdates).toEqual([{ where: { id: 's2' }, data: { priceMinor: 250 } }]);
  });
  it('matches a variation by its sku_code and by option values', async () => {
    const t = make(prod({ status: 'DRAFT' }));
    await t.run(file({ options: [], skus: [{ code: 'BX-001-50', priceMinor: 999, currency: 'MYR', values: [] }] }));
    expect(t.calls.skuUpdates).toEqual([{ where: { id: 's2' }, data: { priceMinor: 999 } }]);
  });
  it('reports a variation it cannot find instead of inventing one', async () => {
    const t = make(prod());
    const r: any = await t.run(file({ skus: [{ priceMinor: 100, currency: 'MYR', values: ['100 ml'] }] }));
    expect(r.notes[0]).toMatch(/was not found/);
    expect(t.calls.revision).toEqual([]);
  });
  it('refuses a product that is waiting for review', async () => {
    const r = await make(prod({ status: 'PENDING' })).run(file());
    expect(r).toMatch(/waiting for review/);
  });
  it('changes where stock is kept at once, only when the file says so', async () => {
    const a = make(prod());
    await a.run(file({ stockLocation: 'BOTH' }));
    expect(a.calls.productUpdates).toEqual([]);
    const b = make(prod());
    await b.run(file({ stockLocation: 'BOTH', stockLocationSet: true }));
    expect(b.calls.productUpdates).toEqual([{ stockLocation: 'BOTH' }]);
  });
});
