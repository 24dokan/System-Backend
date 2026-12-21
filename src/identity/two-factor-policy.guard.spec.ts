import { rolesRequiring2fa } from './two-factor-policy.guard';

describe('two-step login policy', () => {
  it('reads the roles it applies to and ignores anything else', () => {
    expect(rolesRequiring2fa('ADMIN')).toEqual(['ADMIN']);
    expect(rolesRequiring2fa(' admin , seller ')).toEqual(['ADMIN', 'SELLER']);
    expect(rolesRequiring2fa('CUSTOMER,root')).toEqual([]);
    expect(rolesRequiring2fa(undefined)).toEqual([]);
    expect(rolesRequiring2fa('')).toEqual([]);
  });
});
