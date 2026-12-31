// Sign-in events in the audit trail (OWASP L-1).
//
// Only two-factor wrote anything before this: successful and failed password
// sign-ins, PIN sign-ins and account deletion all left no trace. For BSI
// APP.3.1 / ISO 27001 A.8.15 "who signed in, when, and how often unsuccessfully"
// is a mandatory question, and it is the direct countermeasure to the lockout
// added in the H-1 fix — a lock nobody can see is only half a control.
//
// Two properties here are security boundaries rather than behaviour:
//   - an attempt against an UNKNOWN login ID writes nothing, because that path
//     needs no credentials and a row per bad guess would let anyone fill the
//     table from outside;
//   - a failing audit write never fails the sign-in it documents.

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

function build(opts: {
  accounts?: unknown[];
  pinAccount?: unknown;
  auditRecord?: jest.Mock;
}) {
  const prisma = {
    user: {
      findMany: jest.fn().mockResolvedValue(opts.accounts ?? []),
      findUnique: jest.fn().mockResolvedValue(opts.pinAccount ?? null),
      update: jest
        .fn()
        .mockResolvedValue({ failedLoginCount: 1, failedPinCount: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    posDevice: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
  const audit = {
    record: opts.auditRecord ?? jest.fn().mockResolvedValue(undefined),
  };
  const svc = new AuthService(
    prisma as never,
    jwt as never,
    { verifyLogin: jest.fn() } as never,
    audit as never,
  );
  return { svc, prisma, audit };
}

beforeEach(() => {
  compare.mockReset();
  hash.mockReset();
  // `as never`: bcrypt.hash is overloaded (promise and callback forms), so
  // jest.MockedFunction<typeof bcrypt.hash> collapses onto the void-returning
  // signature and mockResolvedValue's parameter degrades to `never`. The cast is
  // the same one auth.lockout.spec.ts:119 uses for the identical reason.
  hash.mockResolvedValue('$2b$12$placeholder' as never);
});

describe('successful sign-in is recorded', () => {
  it('writes auth.login with the account it signed in', async () => {
    compare.mockResolvedValue(true as never);
    const { svc, audit } = build({ accounts: [account()] });

    await svc.login({ email: 'owner@example.com', password: 'right' });

    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        action: 'auth.login',
        entity: 'User',
        entityId: 'u1',
      }),
    );
  });

  it('writes the PIN device on a PIN sign-in', async () => {
    compare.mockResolvedValue(true as never);
    const { svc, audit } = build({ pinAccount: account() });

    await svc.pinLogin({ userId: 'u1', pin: '1234', deviceId: 'phone-7' });

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.pin_login',
        metadata: { credential: 'pin', deviceId: 'phone-7' },
      }),
    );
  });
});

describe('failed sign-in is recorded', () => {
  it('writes auth.login_failed for a wrong password on a real account', async () => {
    compare.mockResolvedValue(false as never);
    const { svc, audit } = build({ accounts: [account()] });

    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        action: 'auth.login_failed',
        metadata: { credential: 'password', attempt: 1 },
      }),
    );
  });

  it('writes auth.pin_login_failed for a wrong PIN on a real account', async () => {
    compare.mockResolvedValue(false as never);
    const { svc, audit } = build({ pinAccount: account() });

    await expect(
      svc.pinLogin({ userId: 'u1', pin: '0000' }),
    ).rejects.toMatchObject({ status: 401 });

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.pin_login_failed',
        metadata: { credential: 'pin', attempt: 1 },
      }),
    );
  });
});

describe('an attempt against an unknown login ID writes nothing', () => {
  it('does not touch the trail when no account matched the email', async () => {
    // The fill-vector boundary: this path is reachable without credentials, so
    // a row per bad guess would be a table anyone could fill from outside.
    compare.mockResolvedValue(false as never);
    const { svc, audit } = build({ accounts: [] });

    await expect(
      svc.login({ email: 'nobody@example.com', password: 'whatever' }),
    ).rejects.toMatchObject({ status: 401 });

    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not touch the trail when the PIN belongs to no account', async () => {
    compare.mockResolvedValue(false as never);
    const { svc, audit } = build({ pinAccount: null });

    await expect(
      svc.pinLogin({ userId: 'ghost', pin: '0000' }),
    ).rejects.toMatchObject({ status: 401 });

    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('a broken trail never breaks sign-in', () => {
  it('signs in even when the audit write throws', async () => {
    // The trail must not be able to lock staff out of the till.
    compare.mockResolvedValue(true as never);
    const auditRecord = jest.fn().mockRejectedValue(new Error('audit is down'));
    const { svc } = build({ accounts: [account()], auditRecord });

    const result = await svc.login({
      email: 'owner@example.com',
      password: 'right',
    });

    expect(result.token).toBe('token');
    expect(result.user.id).toBe('u1');
  });

  it('still rejects a wrong password when the audit write throws', async () => {
    // And it must not turn a failed sign-in into a success either.
    compare.mockResolvedValue(false as never);
    const auditRecord = jest.fn().mockRejectedValue(new Error('audit is down'));
    const { svc } = build({ accounts: [account()], auditRecord });

    await expect(
      svc.login({ email: 'owner@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });
  });
});
