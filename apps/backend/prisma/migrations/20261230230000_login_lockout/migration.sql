-- Failed-sign-in lockout, counted per credential instead of per source IP.
--
-- The per-IP throttle (@Throttle 5/min on login/pin-login) stops a single host
-- from guessing, but a distributed caller spread over many addresses never
-- trips it, and the app-wide limiter behind the web container keys every
-- visitor to the same address. The account therefore has to remember its own
-- failures.
--
-- Password and PIN are kept separate: a shared-terminal PIN typed wrong by a
-- waiter must not lock the manager out of the password login. Both counters
-- reset on a successful sign-in.
--
-- Purely additive and nullable/defaulted, so every pre-existing row starts
-- unlocked (failedLoginCount/failedPinCount default to 0, both lock timestamps
-- are NULL).

-- AlterTable
ALTER TABLE "users" ADD COLUMN "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "loginLockedUntil" TIMESTAMP(3),
ADD COLUMN "failedPinCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "pinLockedUntil" TIMESTAMP(3);
