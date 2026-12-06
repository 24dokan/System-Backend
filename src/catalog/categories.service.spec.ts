import { Category } from '@prisma/client';
import { buildTree, pruneInactive } from './categories.service';

const cat = (id: string, parentId: string | null): Category =>
  ({ id, name: id, parentId, commissionPercent: 0, isActive: true }) as unknown as Category;

describe('buildTree', () => {
  it('nests children under parents', () => {
    const tree = buildTree([cat('a', null), cat('b', 'a'), cat('c', 'b'), cat('d', null)]);
    expect(tree.map((n) => n.id)).toEqual(['a', 'd']);
    expect(tree[0].children[0].children[0].id).toBe('c');
  });
  it('treats an orphan as a root', () => {
    expect(buildTree([cat('x', 'missing')]).map((n) => n.id)).toEqual(['x']);
  });
  it('hides a switched-off category and everything under it', () => {
    const off = { ...cat('a', null), isActive: false };
    const tree = buildTree([off, cat('b', 'a'), cat('d', null)]);
    expect(pruneInactive(tree).map((n) => n.id)).toEqual(['d']);
  });
});
