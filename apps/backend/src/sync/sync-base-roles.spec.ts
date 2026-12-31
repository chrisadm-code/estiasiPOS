// Which base roles a sync batch is allowed to recreate (OWASP M-3).
//
// Roles are out of the log, so a device adopting the server truncates its own
// seeded roles along with the restaurant and then receives accounts whose role
// does not exist locally. Rebuilding them from this build's seed is what keeps
// account adoption working. The security boundary is which names qualify: only
// roles THIS build seeds. A name invented on the peer must never be recreated
// here, or the role's permission set would silently come from the other side —
// exactly what taking roles out of sync was meant to stop.

import { SyncChange, baseRolesToSeed } from './sync.service';

const userRow = (
  restaurantId: unknown,
  roleName: unknown,
  over: Record<string, unknown> = {},
): SyncChange => ({
  tbl: 'users',
  pk: { id: 'u1' },
  pkKey: 'u1',
  op: 'U',
  row: { id: 'u1', restaurantId, roleName, ...over },
  ts: '2026-12-31T10:00:00.000Z',
});

describe('baseRolesToSeed', () => {
  it('collects a seeded base role for the restaurant it belongs to', () => {
    const out = baseRolesToSeed([userRow('r1', 'OWNER')]);
    expect([...out.keys()]).toEqual(['r1']);
    expect([...out.get('r1')!]).toEqual(['OWNER']);
  });

  it('groups several staff rows of one restaurant into one set', () => {
    const out = baseRolesToSeed([
      userRow('r1', 'OWNER'),
      userRow('r1', 'WAITER'),
      userRow('r1', 'OWNER'),
    ]);
    expect(out.size).toBe(1);
    expect([...out.get('r1')!].sort()).toEqual(['OWNER', 'WAITER']);
  });

  it('keeps restaurants apart', () => {
    const out = baseRolesToSeed([
      userRow('r1', 'OWNER'),
      userRow('r2', 'CASHIER'),
    ]);
    expect([...out.keys()].sort()).toEqual(['r1', 'r2']);
    expect([...out.get('r2')!]).toEqual(['CASHIER']);
  });

  it('ignores a custom role invented on the peer', () => {
    // The whole point: the peer may say "this account is a HEAD_CHEF", it may
    // not make this install admit what a HEAD_CHEF can do.
    const out = baseRolesToSeed([userRow('r1', 'HEAD_CHEF')]);
    expect(out.size).toBe(0);
  });

  it('ignores rows for other tables', () => {
    const order: SyncChange = {
      tbl: 'orders',
      pk: { id: 'o1' },
      pkKey: 'o1',
      op: 'U',
      row: { id: 'o1', restaurantId: 'r1', roleName: 'OWNER' },
      ts: '2026-12-31T10:00:00.000Z',
    };
    expect(baseRolesToSeed([order]).size).toBe(0);
  });

  it('ignores a delete, which carries no row', () => {
    const del: SyncChange = {
      tbl: 'users',
      pk: { id: 'u1' },
      pkKey: 'u1',
      op: 'D',
      row: null,
      ts: '2026-12-31T10:00:00.000Z',
    };
    expect(baseRolesToSeed([del]).size).toBe(0);
  });

  it('ignores rows without a usable restaurant or role name', () => {
    expect(baseRolesToSeed([userRow(undefined, 'OWNER')]).size).toBe(0);
    expect(baseRolesToSeed([userRow('r1', undefined)]).size).toBe(0);
    expect(baseRolesToSeed([userRow(42, 'OWNER')]).size).toBe(0);
    expect(baseRolesToSeed([userRow('r1', 7)]).size).toBe(0);
  });

  it('does not trust a role name smuggled in as an object', () => {
    // A JSON body can carry anything; only a plain string is a role name.
    expect(baseRolesToSeed([userRow('r1', { name: 'OWNER' })]).size).toBe(0);
  });
});
