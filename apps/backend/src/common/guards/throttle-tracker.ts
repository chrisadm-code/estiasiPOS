import { createHash } from 'node:crypto';

/**
 * The parts of an Express request the throttle key reads. Narrowed on purpose:
 * working on the raw object would let a typo in a field name compile and
 * silently fall back to the bare address, which is exactly the bug this file
 * fixes.
 */
interface TrackerRequest {
  ip?: string;
  path?: string;
  url?: string;
  socket?: { remoteAddress?: string };
  body?: { email?: unknown; userId?: unknown };
}

/**
 * Rate-limit key: the caller's address, plus which credential is being tried on
 * the three sign-in routes.
 *
 * Keying on the address alone makes the 5/min budget on `/auth/login` a single
 * bucket shared by everyone the server sees as one peer. Behind the web container
 * — and behind a tunnel in front of it — that is every staff member of the
 * restaurant, so five wrong attempts by one person answered 429 to all of them.
 * Anyone on the network could therefore keep the whole restaurant out of its own
 * POS. Mixing in the login identifier gives each credential its own budget while
 * still capping how often one caller may try any single one.
 *
 * Why not trust the forwarded address instead (`TRUST_PROXY`): the web container
 * passes an incoming `X-Forwarded-For` through unchanged (see
 * docs/website-integration.md), so with a trusted hop a client on the LAN could
 * choose the address the limiter sees. That trades a lockout for a bypass.
 * Narrowing on the credential fixes the shared bucket without trusting anything
 * the caller controls.
 *
 * The identifier is hashed rather than used raw: the throttle store is in
 * memory, but a key can surface in a log line or a debug header, and an e-mail
 * address should not.
 *
 * Every other route keeps the plain address, exactly as before.
 *
 * The second parameter is omitted deliberately — a function with fewer
 * parameters still satisfies the throttler's tracker signature.
 */
export function throttleTracker(rawReq: Record<string, any>): string {
  const req = rawReq as TrackerRequest;
  const ip = req.ip ?? req.socket?.remoteAddress ?? '';
  const path = (req.path ?? req.url ?? '').split('?')[0];
  const body = req.body;
  const credential = path.endsWith('/auth/login')
    ? body?.email
    : path.endsWith('/auth/register')
      ? body?.email
      : path.endsWith('/auth/pin-login')
        ? body?.userId
        : undefined;
  if (typeof credential !== 'string' || credential.trim() === '') return ip;
  const digest = createHash('sha256')
    .update(credential.trim().toLowerCase())
    .digest('hex')
    .slice(0, 16);
  return `${ip}|${digest}`;
}
