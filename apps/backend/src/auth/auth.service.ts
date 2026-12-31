import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  STAFF_ROLES,
  type LoginDto,
  type PinLoginDto,
  type RegisterDto,
  type SessionUser,
} from '@estiasipos-restaurant/types';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { TwoFactorService } from './two-factor.service';
import {
  effectivePermissions,
  permissionInclude,
  type PermissionSource,
} from './effective-permissions';

/** A user row with the relations needed to build a session. */
type LoginCandidate = Prisma.UserGetPayload<{
  include: typeof permissionInclude;
}>;

/** bcrypt cost used for every stored password; the timing equaliser must
 * match it or a failed lookup is measurably cheaper than a wrong password. */
const BCRYPT_ROUNDS = 12;

/**
 * Wrong sign-ins allowed against ONE credential before it is refused.
 *
 * The per-IP throttle (@Throttle 5/min on login and pin-login) cannot see a
 * distributed caller: spread over enough addresses, nobody trips it, and
 * behind the web container every visitor shares one address anyway. So the
 * account itself remembers its failures. A 4-digit PIN is only 10,000
 * possibilities — without this, that space is walkable in under an hour.
 *
 * Bounded on purpose: the lock is short and a locked attempt does NOT extend
 * it, so somebody who knows a login ID cannot keep the real holder out
 * indefinitely. The residual cost is that a determined attacker can lock an
 * account out for LOCKOUT_MS at a time; that is the accepted trade for a
 * closed-signup, self-hosted install, where the alternative — unlimited
 * guessing — is strictly worse.
 */
const LOCKOUT_AFTER = 5;
const LOCKOUT_MS = 15 * 60_000;

/**
 * Hash compared against when no account matched, so an unknown login ID costs
 * the same wall-clock time as a wrong password on a real one. Computed lazily
 * once per process at the same cost as register(), then reused. The plaintext
 * is meaningless and never matches a user-supplied password.
 */
let dummyHash: Promise<string> | null = null;
function dummyPasswordHash(): Promise<string> {
  dummyHash ??= bcrypt.hash(
    `timing-equaliser-${Date.now()}-${Math.random()}`,
    BCRYPT_ROUNDS,
  );
  return dummyHash;
}

/**
 * How long the account is blocked once it reaches LOCKOUT_AFTER failures.
 *
 * Three tiers — 15 min for 5-9 failures a credential, 30 min for 10-14, one
 * hour from 15 on. The tiers exist because a flat lock still allows 480
 * guesses a day, which is 21 days for a 4-digit PIN; escalating takes that to
 * a handful of guesses per day inside a day or two. The cap at one hour is
 * deliberate: an attacker who knows a login ID must not be able to shut a real
 * person out for longer than a shift, so the lockout of a genuine user stays
 * bounded.
 */
function lockDurationMs(failures: number): number {
  const tier = Math.min(
    2,
    Math.floor(Math.max(0, failures - LOCKOUT_AFTER) / LOCKOUT_AFTER),
  );
  return LOCKOUT_MS * 2 ** tier;
}

/** 429 for a signed-in-attempt against a locked credential, with a wait the UI can show. */
function lockException(until: Date): HttpException {
  const msLeft = Math.max(0, until.getTime() - Date.now());
  const minutes = Math.max(1, Math.ceil(msLeft / 60_000));
  return new HttpException(
    {
      message: `Too many failed sign-ins. Try again in ${minutes} ${
        minutes === 1 ? 'minute' : 'minutes'
      }.`,
      code: 'SIGN_IN_LOCKED',
      retryAfterSeconds: Math.max(1, Math.ceil(msLeft / 1000)),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly twoFactor: TwoFactorService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Writes an audit row, and never lets that fail the sign-in it documents.
   *
   * Sign-in is the path that must keep working when the audit table is
   * unavailable for any reason; an audit trail that can lock people out of the
   * till is worse than a gap in the trail. The failure is logged loudly instead.
   *
   * Deliberately NOT called for attempts against an unknown login ID: that path
   * is reachable without credentials, and writing a row per bad guess would let
   * anyone fill the table from outside. An attempt only earns a row once it has
   * actually been compared against a real account, which bounds it by the
   * login throttle rather than by nothing.
   */
  private async safeAudit(
    input: Parameters<AuditService['record']>[0],
  ): Promise<void> {
    try {
      await this.audit.record(input);
    } catch (e) {
      this.logger.warn(
        `audit write failed for ${input.action}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * Counts one wrong password against every account this attempt was compared
   * to, and locks each one that reached the threshold.
   *
   * The increment is atomic (`{ increment: 1 }`) rather than a read-modify-
   * write: parallel guesses would otherwise all read the same count and the
   * last write would win, letting a burst slip past the threshold — the same
   * reason TableSessionsService increments rather than assigns.
   *
   * An empty list still costs one round trip. That is deliberate: an unknown
   * login ID must not answer measurably faster than a wrong password on a real
   * account, which is the property the dummy-hash equaliser establishes for
   * the bcrypt cost. Without this pad the extra writes would reintroduce user
   * enumeration through response timing.
   */
  private async recordPasswordFailures(userIds: string[]): Promise<void> {
    if (userIds.length === 0) {
      await this.prisma.user.updateMany({
        where: { id: { in: [] } },
        data: { failedLoginCount: { increment: 1 } },
      });
      return;
    }
    for (const userId of userIds) {
      const row = await this.prisma.user.update({
        where: { id: userId },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      // Not awaited, and only for accounts this attempt was really compared
      // against. Both details matter:
      //  - Only real accounts: the unknown-ID path is reachable without
      //    credentials, so a row per bad guess would be a table anyone could
      //    fill from outside. Here the write is bounded by the login throttle.
      //  - Not awaited: an INSERT costs a fraction of a bcrypt compare at cost
      //    12, but it is a SYSTEMATIC difference, and a mean over many requests
      //    would still recover "this address exists". Keeping it off the
      //    response path preserves the equaliser spendDummyChecks builds.
      void this.safeAudit({
        userId,
        action: 'auth.login_failed',
        entity: 'User',
        entityId: userId,
        metadata: { credential: 'password', attempt: row.failedLoginCount },
      });
      if (row.failedLoginCount < LOCKOUT_AFTER) continue;
      const until = new Date(Date.now() + lockDurationMs(row.failedLoginCount));
      await this.prisma.user.update({
        where: { id: userId },
        data: { loginLockedUntil: until },
      });
      this.logger.warn(
        `Account ${userId} locked until ${until.toISOString()} after ${row.failedLoginCount} failed password sign-ins`,
      );
    }
  }

  /** Same contract as recordPasswordFailures, for the PIN credential. */
  private async recordPinFailure(userId: string): Promise<void> {
    const row = await this.prisma.user.update({
      where: { id: userId },
      data: { failedPinCount: { increment: 1 } },
      select: { failedPinCount: true },
    });
    // Same reasoning as recordPasswordFailures: only for a PIN actually
    // compared against a real account, and off the response path.
    void this.safeAudit({
      userId,
      action: 'auth.pin_login_failed',
      entity: 'User',
      entityId: userId,
      metadata: { credential: 'pin', attempt: row.failedPinCount },
    });
    if (row.failedPinCount < LOCKOUT_AFTER) return;
    const until = new Date(Date.now() + lockDurationMs(row.failedPinCount));
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinLockedUntil: until },
    });
    this.logger.warn(
      `Account ${userId} PIN locked until ${until.toISOString()} after ${row.failedPinCount} failed PIN sign-ins`,
    );
  }

  /** Clears the password counters after a successful sign-in. No-op when already clear. */
  private async clearPasswordFailures(
    userId: string,
    known: { failedLoginCount?: number | null; loginLockedUntil?: Date | null },
  ): Promise<void> {
    if (!known.failedLoginCount && !known.loginLockedUntil) return;
    await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, loginLockedUntil: null },
    });
  }

  /** Clears the PIN counters after a successful sign-in. No-op when already clear. */
  private async clearPinFailures(
    userId: string,
    known: { failedPinCount?: number | null; pinLockedUntil?: Date | null },
  ): Promise<void> {
    if (!known.failedPinCount && !known.pinLockedUntil) return;
    await this.prisma.user.update({
      where: { id: userId },
      data: { failedPinCount: 0, pinLockedUntil: null },
    });
  }

  private toSessionUser(user: {
    id: string;
    restaurantId: string;
    name: string;
    roleId: string;
    role: { name: string; permissions: { permission: { key: string } }[] };
    permissionOverrides?: PermissionSource['permissionOverrides'];
  }): SessionUser {
    return {
      id: user.id,
      restaurantId: user.restaurantId,
      name: user.name,
      roleId: user.roleId,
      roleName: user.role.name,
      permissions: effectivePermissions(user),
    };
  }

  /**
   * Delete my own account (an app-store requirement). The person's details are
   * erased and the login closed; order and payment rows that point at the user
   * stay, because tax records must be kept. The last active owner cannot do
   * this, or the restaurant would be locked out.
   */
  async deleteOwnAccount(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Password is incorrect');
    }
    if (user.role.name === 'OWNER') {
      const otherOwners = await this.prisma.user.count({
        where: {
          restaurantId: user.restaurantId,
          isActive: true,
          id: { not: user.id },
          role: { name: 'OWNER' },
        },
      });
      if (otherOwners === 0) {
        throw new ConflictException(
          'You are the only owner. Make someone else an owner first, or contact support to close the restaurant.',
        );
      }
    }
    const scrambled = await bcrypt.hash(
      `${userId}:${Date.now()}:${Math.random()}`,
      BCRYPT_ROUNDS,
    );
    await this.prisma.$transaction([
      this.prisma.deviceToken.deleteMany({ where: { userId } }),
      this.prisma.notification.deleteMany({
        where: { recipientUserId: userId },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          name: 'Deleted user',
          email: null,
          phone: null,
          passwordHash: scrambled,
          pinHash: null,
          isActive: false,
          riderOnline: false,
          riderLat: null,
          riderLng: null,
          riderLocationAt: null,
          dashboardPrefs: Prisma.JsonNull,
          twoFactorSecret: null,
          twoFactorEnabled: false,
          twoFactorRecoveryHashes: [],
        },
      }),
    ]);

    // Written AFTER the erasure, deliberately. The row keeps `userId` pointing at
    // an account that is now inactive and anonymised, and AuditLog.userId is
    // onDelete: SetNull anyway, so the entry survives any later hard delete. It
    // records that the deletion happened and who did it, not the details that
    // were just erased — the point of the deletion is that they are gone.
    await this.safeAudit({
      userId: user.id,
      restaurantId: user.restaurantId,
      action: 'auth.account_deleted',
      entity: 'User',
      entityId: user.id,
      metadata: { self: true },
    });
    return { ok: true };
  }

  async login(dto: LoginDto) {
    const include = permissionInclude;
    const id = dto.email.trim();
    let user: LoginCandidate | null = null;
    // Count the password checks actually performed so the unknown-ID path can
    // pad itself to the very same cost (see spendDummyChecks below).
    let passwordChecks = 0;
    // Every account this attempt was compared against. A wrong password is
    // counted against each of them, because one address can belong to an
    // account in several restaurants on a multi-tenant server.
    const tried: string[] = [];
    // The latest lock among the accounts this ID resolves to, if any account is
    // locked right now.
    let lockedUntil: Date | null = null;
    // An email address, or a phone number as the login ID (delivery riders).
    // Every failure gives the same message so nothing reveals which IDs exist.
    if (id.includes('@')) {
      // An email is unique per restaurant, not across the server, so try every active account with it and take
      // the one whose password matches. Picking an arbitrary first row let a second restaurant's staff account
      // with the same email shadow the real one and lock its owner out.
      const candidates = await this.prisma.user.findMany({
        where: { email: id, isActive: true },
        include,
        orderBy: { createdAt: 'asc' },
        take: 10,
      });
      for (const u of candidates) {
        passwordChecks++;
        // The password is always compared, even on a locked account. Skipping
        // the compare would make a locked account answer faster than a live
        // one, and that difference alone tells an attacker the address exists.
        const lockedAt =
          u.loginLockedUntil && u.loginLockedUntil > new Date()
            ? u.loginLockedUntil
            : null;
        const matches = await bcrypt.compare(dto.password, u.passwordHash);
        if (matches) {
          if (lockedAt) {
            // Right password, but the account is inside its lockout window.
            // Reported as a wait, not as a success, and not as a count.
            if (!lockedUntil || lockedAt > lockedUntil) lockedUntil = lockedAt;
            continue;
          }
          user = u;
          break;
        }
        // A wrong password on an already-locked account is neither counted
        // (that would extend the lock) nor reported as a lock: the 429 is
        // reserved for the correct password above, so failing with guesses can
        // never be used to probe whether an address exists.
        if (!lockedAt) tried.push(u.id);
      }
    } else {
      const found = await this.findLoginCandidate(id, dto.password);
      user = found.user;
      passwordChecks = found.checks;
      tried.push(...found.tried);
      lockedUntil = found.lockedUntil;
    }
    if (!user) {
      // Spend the same bcrypt cost when the ID is unknown, so timing does not
      // reveal whether the account exists.
      await this.spendDummyChecks(dto.password, passwordChecks);
      // Counted only when nothing matched: a wrong password tried against a
      // first tenant before the right one matched does not penalise the other.
      await this.recordPasswordFailures(tried);
      // `lockedUntil` is only ever set by a password that MATCHED, so this 429
      // can only fire for somebody who already knows the credential. A wrong
      // password on a locked account stays a plain 401 above, which keeps the
      // lockout from becoming an existence oracle.
      if (lockedUntil) throw lockException(lockedUntil);
      throw new UnauthorizedException('Invalid login ID or password');
    }

    // Only asked for after the password is right, so the response never
    // reveals which emails exist or which accounts use two-factor.
    if (user.twoFactorEnabled) {
      await this.twoFactor.verifyLogin(user, dto.totp);
    }

    // A phone that was removed by the owner cannot sign in again until it is allowed back.
    if (dto.deviceId) {
      const d = await this.prisma.posDevice.findUnique({
        where: {
          restaurantId_deviceId: {
            restaurantId: user.restaurantId,
            deviceId: dto.deviceId,
          },
        },
        select: { revokedAt: true },
      });
      if (d?.revokedAt) {
        throw new ForbiddenException({
          message: 'This phone was removed by the owner.',
          code: 'DEVICE_REVOKED',
        });
      }
    }
    // Only after everything above passed: a correct password followed by a
    // wrong 2FA code throws before this line, so it must not clear the count.
    await this.clearPasswordFailures(user.id, user);
    // Awaited on the success path: nothing here is timing-sensitive any more
    // (the caller learns nothing it did not already know from the token), and a
    // sign-in is exactly the event the trail must not lose.
    await this.safeAudit({
      userId: user.id,
      action: 'auth.login',
      entity: 'User',
      entityId: user.id,
      metadata: { credential: 'password', deviceId: dto.deviceId ?? null },
    });
    return this.issueSession(user, dto.deviceId);
  }

  /**
   * Run dummy bcrypt compares until at least one has happened, so a login that
   * matched no account costs what a failed password on a real account costs.
   * Reusing the same dummy hash keeps the per-call cost identical.
   */
  private async spendDummyChecks(
    password: string,
    done: number,
  ): Promise<void> {
    const hash = await dummyPasswordHash();
    for (let i = done; i < Math.max(done, 1); i++) {
      await bcrypt.compare(password, hash);
    }
  }

  /**
   * Phone-number login: compare real digits, then the password, against every
   * active match.
   *
   * Returns the accounts compared against (`tried`) and the latest lock among
   * them, so the caller can count a failure against each and report a locked
   * account. Every candidate is compared, locked or not, so none can be told
   * apart from a live one by response time.
   */
  private async findLoginCandidate(
    id: string,
    password: string,
  ): Promise<{
    user: LoginCandidate | null;
    checks: number;
    tried: string[];
    lockedUntil: Date | null;
  }> {
    const tail = id.replace(/\D/g, '').slice(-10);
    if (tail.length < 6)
      return { user: null, checks: 0, tried: [], lockedUntil: null };
    const candidates = await this.prisma.user.findMany({
      where: { isActive: true, phone: { endsWith: tail.slice(-6) } },
      include: permissionInclude,
      take: 10,
    });
    let checks = 0;
    const tried: string[] = [];
    let lockedUntil: Date | null = null;
    for (const u of candidates) {
      if ((u.phone ?? '').replace(/\D/g, '').slice(-10) !== tail) continue;
      checks++;
      // Always compare, for the same reason as the email path: a locked
      // account that skipped bcrypt would answer faster than a live one and
      // reveal that the number exists.
      const lockedAt =
        u.loginLockedUntil && u.loginLockedUntil > new Date()
          ? u.loginLockedUntil
          : null;
      const matches = await bcrypt.compare(password, u.passwordHash);
      if (matches) {
        if (lockedAt) {
          if (!lockedUntil || lockedAt > lockedUntil) lockedUntil = lockedAt;
          continue;
        }
        return { user: u, checks, tried, lockedUntil };
      }
      if (!lockedAt) tried.push(u.id);
    }
    return { user: null, checks, tried, lockedUntil };
  }

  async register(dto: RegisterDto) {
    // Sign-up is first-run setup. Once the server has a restaurant, anyone on
    // the network creating another would get an OWNER role - which carries the
    // instance-wide backup, update and sync permissions - so it stays closed
    // unless the host opts in (ALLOW_PUBLIC_SIGNUP=true) to run several tenants.
    if (
      process.env.ALLOW_PUBLIC_SIGNUP !== 'true' &&
      (await this.hasAnyRestaurant())
    ) {
      throw new ForbiddenException(
        'Sign-up is closed on this server. Ask the restaurant owner to create your account.',
      );
    }
    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email },
    });
    if (existing) {
      throw new BadRequestException(
        'An account with this email already exists',
      );
    }

    // Permissions are global, not per-tenant — upsert (idempotent) outside
    // the transaction below rather than re-creating them per restaurant.
    for (const permission of PERMISSIONS) {
      await this.prisma.permission.upsert({
        where: { key: permission.key },
        update: {},
        create: permission,
      });
    }
    const allPermissions = await this.prisma.permission.findMany();
    const permissionByKey = new Map(allPermissions.map((p) => [p.key, p]));

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const owner = await this.prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: { name: dto.restaurantName },
      });
      const branch = await tx.branch.create({
        data: { restaurantId: restaurant.id, name: dto.branchName },
      });

      let ownerRoleId = '';
      for (const roleName of STAFF_ROLES) {
        const role = await tx.role.create({
          data: {
            restaurantId: restaurant.id,
            name: roleName,
            label: roleName.replace(/_/g, ' '),
          },
        });
        if (roleName === 'OWNER') ownerRoleId = role.id;

        const grantedKeys = DEFAULT_ROLE_PERMISSIONS[roleName];
        await tx.rolePermission.createMany({
          data: grantedKeys
            .map((key) => permissionByKey.get(key))
            .filter((p): p is NonNullable<typeof p> => Boolean(p))
            .map((permission) => ({
              roleId: role.id,
              permissionId: permission.id,
            })),
        });
      }

      const user = await tx.user.create({
        data: {
          restaurantId: restaurant.id,
          roleId: ownerRoleId,
          name: dto.ownerName,
          email: dto.email,
          passwordHash,
        },
        include: permissionInclude,
      });

      await tx.userBranch.create({
        data: { userId: user.id, branchId: branch.id },
      });

      return user;
    });

    // First-run signup creates an OWNER, which carries the instance-wide backup,
    // update and sync permissions. That is the single most consequential account
    // this system can mint, so it gets a row even though the actor and the
    // subject are the same person.
    await this.safeAudit({
      userId: owner.id,
      restaurantId: owner.restaurantId,
      action: 'auth.registered',
      entity: 'User',
      entityId: owner.id,
      metadata: {
        restaurantName: dto.restaurantName,
        branchName: dto.branchName,
      },
    });

    return this.issueSession(owner);
  }

  async hasAnyRestaurant(): Promise<boolean> {
    const restaurant = await this.prisma.restaurant.findFirst({
      select: { id: true },
    });
    return restaurant !== null;
  }

  async pinLogin(dto: PinLoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: dto.userId },
      include: permissionInclude,
    });

    // One message for every failure. Distinct "not available" vs "incorrect"
    // text let an unauthenticated caller enumerate valid staff userIds. An
    // unknown/two-factor account also pays a real bcrypt compare against the
    // dummy hash so its timing matches a wrong PIN on a live account.
    const reject = () => new UnauthorizedException('Incorrect PIN');
    if (!user || !user.isActive || !user.pinHash || user.twoFactorEnabled) {
      await this.spendDummyChecks(dto.pin, 0);
      throw reject();
    }

    // A 4-digit PIN is only 10,000 possibilities, and the per-IP throttle does
    // not stop a distributed caller. So the account remembers its own failures.
    //
    // The pinHash is compared even while the account is locked, and the 429 is
    // raised only when the PIN is actually correct. Returning 429 on a wrong
    // PIN would make the lockout itself an oracle: five guesses would then tell
    // an attacker whether a userId exists, which is exactly what the single
    // neutral message above is there to prevent.
    const lockedAt =
      user.pinLockedUntil && user.pinLockedUntil > new Date()
        ? user.pinLockedUntil
        : null;
    const valid = await bcrypt.compare(dto.pin, user.pinHash);
    if (!valid) {
      // Not counted while locked: that would let an attacker hold the lock open.
      if (!lockedAt) await this.recordPinFailure(user.id);
      throw reject();
    }
    if (lockedAt) throw lockException(lockedAt);
    await this.clearPinFailures(user.id, user);
    await this.safeAudit({
      userId: user.id,
      action: 'auth.pin_login',
      entity: 'User',
      entityId: user.id,
      metadata: { credential: 'pin', deviceId: dto.deviceId ?? null },
    });

    // Bind the session to the device like password login, so a PIN login on a
    // phone that was later revoked (did removed from the device list) is
    // refused by JwtStrategy instead of outliving the revocation.
    return this.issueSession(user, dto.deviceId);
  }

  /**
   * Public demo only (DEMO_MODE=true on the demo server; refused everywhere else). Signs a visitor in as the configured demo
   * user with no password. The session carries `demo: true`, which the demo guard uses to block anything dangerous.
   */
  async demoLogin() {
    if (process.env.DEMO_MODE !== 'true')
      throw new NotFoundException('Not found');
    const email = process.env.DEMO_USER_EMAIL;
    if (!email) throw new NotFoundException('The demo user is not configured');
    const user = await this.prisma.user.findFirst({
      where: { email, isActive: true },
      include: permissionInclude,
    });
    if (!user)
      throw new NotFoundException(
        'The demo is being reset. Please try again in a minute.',
      );
    const sessionUser = this.toSessionUser(user);
    const token = await this.jwt.signAsync(
      { sub: user.id, demo: true, ms: Date.now() },
      { expiresIn: '3h' },
    );
    return { token, user: sessionUser };
  }

  private async issueSession(
    user: Parameters<AuthService['toSessionUser']>[0],
    deviceId?: string,
  ) {
    const sessionUser = this.toSessionUser(user);
    // `did` binds the session to one phone: JwtStrategy refuses it once that phone is removed.
    const token = await this.jwt.signAsync(
      deviceId
        ? { sub: user.id, did: deviceId, ms: Date.now() }
        : { sub: user.id, ms: Date.now() },
    );
    return { token, user: sessionUser };
  }
}
