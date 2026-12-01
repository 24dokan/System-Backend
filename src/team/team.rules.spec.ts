import { ownerOf } from './team.rules';

describe('ownerOf', () => {
  it('is the oldest login', () => {
    const u = [{ id: 'b', createdAt: new Date('2026-02-01') }, { id: 'a', createdAt: new Date('2026-01-01') }, { id: 'c', createdAt: new Date('2026-03-01') }];
    expect(ownerOf(u)?.id).toBe('a');
  });
  it('breaks a tie by id so the answer is stable', () => {
    const d = new Date('2026-01-01');
    expect(ownerOf([{ id: 'z', createdAt: d }, { id: 'm', createdAt: d }])?.id).toBe('m');
  });
  it('is nobody when there are no logins', () => expect(ownerOf([])).toBe(undefined));
});
