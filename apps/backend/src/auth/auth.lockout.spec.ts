// Account-level sign-in lockout.
//
// The per-IP throttle cannot see a distributed caller, and behind the web
// container every visitor shares one address, so the account has to remember
// its own failures. These tests pin the behaviour that makes the lockout safe:
// it counts per credential, it does not extend itself, and it does not leak
// whether an ID exists through timing or through the failure message.

import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn(),
}));

const compare = bcrypt.compare as jest.MockedFunction<typeof bcrypt.compare>;
const hash = bcrypt.hash as jest.MockedFunction<typeof bcrypt.hash>;

function account(over: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    restaurantId: 'r1',
    name: 'Owner',
    roleId: 'role1',
    email: 'owner@example.com',
    phone: null,
    isActive: true,
    passwordHash: '$2b$12$stored',
    pinHash: '$2b$12$pin',
    twoFactorEnabled: false,
    failedLoginCount: 0,
    loginLockedUntil: null,
    failedPinCount: 0,
    pinLockedUntil: null,
    role: { name: 'OWNER', permissions: [] },
    permissionOverrides: [],
    ...over,
  };
}

/** The fields of a `user.update` call this suite inspects. */
interface UpdateArgs {
  data?: {
    failedLoginCount?: number | { increment: number };
    loginLockedUntil?: Date | null;
    failedPinCount?: number | { increment: number };
    pinLockedUntil?: Date | null;
  };
}

/**
 * The recorded `user.update` calls, typed. `mock.calls` is `any[][]`, so reading
 * it inline is an unsafe access in every assertion; narrowing once here keeps
 * the tests readable and the lint honest.
 */
function updateArgs(prisma: { user: { update: jest.Mock } }): UpdateArgs[] {
  // `mock.calls` is `any[][]`; widening to unknown[][] first keeps the [0]
  // index a checked access rather than an unsafe member read.
  const calls = prisma.user.update.mock.calls as unknown[][];
  return calls.map((c) => c[0] as UpdateArgs);
}

/**
 * A prisma double whose `update` reports the incremented counter back, so the
 * service decides on a realistic value instead of a hard-coded one.
 */
function build(opts: {
  accounts?: unknown[];
  pinAccount?: unknown;
  counts?: { login?: number; pin?: number };
}) {
  const loginCounts = opts.counts?.login;
  const pinCounts = opts.counts?.pin;
  const prisma = {
    user: {
      findMany: jest.fn().mockResolvedValue(opts.accounts ?? []),
      findUnique: jest.fn().mockResolvedValue(opts.pinAccount ?? null),
      update: jest.fn().mockImplementation((args: UpdateArgs) => {
        if (args.data?.failedLoginCount) {
          return Promise.resolve({ failedLoginCount: loginCounts ?? 1 });
        }
        if (args.data?.failedPinCount) {
          return Promise.resolve({ failedPinCount: pinCounts ?? 1 });
        }
        return Promise.resolve({});
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    posDevice: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
  // Sign-in writes an audit row (OWASP L-1). Stubbed, not asserted, here: this
  // suite is about lockout and timing, and a rejected attempt must behave the
  // same whether or not the trail is writable.
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const svc = new AuthService(
    prisma as never,
    jwt as never,
    {
      verifyLogin: jest.fn(),
    } as never,
    audit as never,
  );
  return { svc, prisma };
}

/** The lock writes are any `update` carrying a lock timestamp, not a counter. */
function lockWrites(prisma: { user: { update: jest.Mock } }): UpdateArgs[] {
  return updateArgs(prisma).filter(
    (a) => a.data?.loginLockedUntil || a.data?.pinLockedUntil,
  );
}

beforeEach(() => {
  compare.mockReset();
  hash.mockReset();
  compare.mockResolvedValue(false as never);
  hash.mockResolvedValue('$2b$12$dummy' as never);
});

describe('password lockout', () => {
  it('counts a wrong password against the account and does not lock below the threshold', async () => {
    const { svc, prisma } = build({
      accounts: [account()],
      counts: { login: 3 },
    });
    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });

    const counterWrites = updateArgs(prisma).filter(
      (a) => a.data?.failedLoginCount !== undefined,
    );
    expect(counterWrites).toHaveLength(1);
    expect(counterWrites[0].data?.failedLoginCount).toEqual({ increment: 1 });
    expect(lockWrites(prisma)).toHaveLength(0);
  });

  it('locks the account once the fifth failure lands', async () => {
    const { svc, prisma } = build({
      accounts: [account()],
      counts: { login: 5 },
    });
    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });

    const locks = lockWrites(prisma);
    expect(locks).toHaveLength(1);
    // 5 failures is the first tier: 15 minutes.
    const until = locks[0].data?.loginLockedUntil as Date;
    const minutes = (until.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
  });

  it('escalates the lock for a credential that keeps failing', async () => {
    const { svc, prisma } = build({
      accounts: [account()],
      counts: { login: 10 },
    });
    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });

    const until = lockWrites(prisma)[0].data?.loginLockedUntil as Date;
    const minutes = (until.getTime() - Date.now()) / 60_000;
    // Second tier: 30 minutes, so a 4-digit PIN space cannot be walked at a
    // steady 480 guesses a day.
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('answers a locked account exactly like an unknown one when the password is wrong', async () => {
    const until = new Date(Date.now() + 10 * 60_000);
    const { svc, prisma } = build({
      accounts: [account({ loginLockedUntil: until, failedLoginCount: 5 })],
    });
    // A wrong password on a locked account is still a plain 401. Answering 429
    // here would turn five guesses into an existence oracle: locked answers
    // for a real address, 401 for a made-up one.
    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });

    // Not counted, so an attacker cannot hold the lock open by hammering the form.
    expect(lockWrites(prisma)).toHaveLength(0);
    // Still compared, so the locked account costs the same as a live one.
    expect(compare).toHaveBeenCalled();
  });

  it('reports the wait only when the correct password hits a locked account', async () => {
    compare.mockResolvedValue(true as never);
    const until = new Date(Date.now() + 10 * 60_000);
    const { svc, prisma } = build({
      accounts: [account({ loginLockedUntil: until, failedLoginCount: 5 })],
    });
    await expect(
      svc.login({ email: 'owner@example.com', password: 'right' }),
    ).rejects.toMatchObject({ status: 429 });

    // Knowing the password already proves the account exists, so the honest
    // answer here discloses nothing new.
    expect(lockWrites(prisma)).toHaveLength(0);
  });

  it('clears both counters after a successful sign-in', async () => {
    compare.mockResolvedValue(true as never);
    const { svc, prisma } = build({
      accounts: [account({ failedLoginCount: 2, loginLockedUntil: null })],
    });
    await svc.login({ email: 'owner@example.com', password: 'right' });

    const clears = updateArgs(prisma).filter(
      (a) => a.data?.failedLoginCount === 0,
    );
    expect(clears).toHaveLength(1);
    expect(clears[0].data?.loginLockedUntil).toBeNull();
  });
});

describe('PIN lockout', () => {
  it('locks the PIN credential, and only that one', async () => {
    const { svc, prisma } = build({
      pinAccount: account(),
      counts: { pin: 5 },
    });
    await expect(
      svc.pinLogin({ userId: 'u1', pin: '1234' }),
    ).rejects.toMatchObject({ status: 401 });

    expect(lockWrites(prisma)).toHaveLength(1);
    const written = lockWrites(prisma)[0]?.data;
    expect(written).toBeDefined();
    expect(written?.pinLockedUntil).toBeInstanceOf(Date);
    // A waiter fat-fingering a terminal PIN must never lock the password login.
    expect(written?.loginLockedUntil).toBeUndefined();
  });

  it('answers a locked PIN like an unknown one when the PIN is wrong', async () => {
    const until = new Date(Date.now() + 5 * 60_000);
    const { svc, prisma } = build({
      pinAccount: account({ pinLockedUntil: until, failedPinCount: 5 }),
    });
    await expect(
      svc.pinLogin({ userId: 'u1', pin: '1234' }),
    ).rejects.toMatchObject({ status: 401, message: 'Incorrect PIN' });
    // Not counted while locked, and still compared against the real hash so the
    // locked account costs what a live one costs.
    expect(compare).toHaveBeenCalledTimes(1);
    expect(lockWrites(prisma)).toHaveLength(0);
  });

  it('reports the wait only when the correct PIN hits a locked account', async () => {
    compare.mockResolvedValue(true as never);
    const until = new Date(Date.now() + 5 * 60_000);
    const { svc } = build({
      pinAccount: account({ pinLockedUntil: until, failedPinCount: 5 }),
    });
    await expect(
      svc.pinLogin({ userId: 'u1', pin: '1234' }),
    ).rejects.toMatchObject({ status: 429 });
  });

  it('keeps an unknown userId indistinguishable from a live one', async () => {
    const { svc } = build({ pinAccount: null });
    await expect(
      svc.pinLogin({ userId: 'ghost', pin: '1234' }),
    ).rejects.toMatchObject({ status: 401, message: 'Incorrect PIN' });
    // One dummy compare, same as a wrong PIN on a real account.
    expect(compare).toHaveBeenCalledTimes(1);
  });
});
