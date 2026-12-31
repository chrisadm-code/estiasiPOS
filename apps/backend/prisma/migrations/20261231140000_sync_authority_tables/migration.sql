-- Take the authority tables out of sync (OWASP M-3, option A).
--
-- WHAT WAS WRONG
-- `roles`, `role_permissions`, `user_permission_overrides` and `audit_logs`
-- were all synchronised. A peer holding the shared SYNC_API_KEY could therefore
-- rewrite the permission sets, hand an existing account a role that can do
-- everything, and forge or overwrite audit entries. The credential scrub added
-- in 20261213230000 does not help with any of that: it strips secrets, not
-- authority. Worst of the four is `users.roleId`, which stayed peer-writable —
-- permissions are recomputed from the role on EVERY request
-- (auth/effective-permissions.ts), so a pushed roleId takes effect on the
-- victim's already-open session. A fresh login is not needed and no password is
-- touched.
--
-- WHY THESE FOUR AND NOT MORE
-- The sync channel is already single-tenant by guard (sync-key.guard.ts refuses
-- when a second restaurant exists or public signup is on), so this is one
-- installation with several devices, not tenant A against tenant B. Roles are
-- authority INSIDE that one restaurant, and every install seeds the same base
-- roles itself, so replicating them was never needed for a device to work.
--
-- WHY roleId IS TRANSLATED AND NOT JUST DROPPED
-- users.roleId is NOT NULL with a foreign key. Role ids are per-install cuids
-- (create at register, @default(cuid())), so an id from the peer does not exist
-- here and the INSERT would fail for every account. Capturing `roleName`
-- alongside the row and resolving the LOCAL role id by that name on arrival
-- keeps ordinary account adoption working while still refusing to carry the
-- peer's authority verbatim. A role name that does not exist locally is left
-- unresolved on purpose: the row then fails its foreign key and is reported as
-- a conflict, which is visible, instead of being guessed into some other role.

-- 1. The table list. Re-stated in full because CREATE OR REPLACE on a SQL
--    function has no way to append to the existing body.
CREATE OR REPLACE FUNCTION sync_is_synced_table(t text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT t NOT LIKE 'sync\_%' AND t NOT IN (
    '_prisma_migrations', 'backups', 'backup_config',
    'webhook_deliveries', 'download_stats', 'verifactu_records',
    'verifactu_settings', 'mydata_settings',
    'staff_api_keys', 'integration_api_keys', 'device_tokens',
    'webhook_endpoints', 'integration_connections',
    'payment_gateway_connections',
    'table_sessions', 'table_session_grants', 'table_accesses',
    -- Authority, not data (OWASP M-3, 2026-12-31).
    'roles', 'role_permissions', 'user_permission_overrides',
    'audit_logs'
  )
$$;

-- 2. Stop capturing them. Adding them to the denylist above only changes which
--    NEW tables get a trigger; the triggers already created on these four keep
--    firing until they are dropped. Both steps are needed.
DROP TRIGGER IF EXISTS sync_log ON roles;
DROP TRIGGER IF EXISTS sync_log ON role_permissions;
DROP TRIGGER IF EXISTS sync_log ON user_permission_overrides;
DROP TRIGGER IF EXISTS sync_log ON audit_logs;

-- 3. Drop what the old triggers already captured. Leaving these in the log
--    would let the next pull replay exactly the writes this migration exists to
--    stop.
DELETE FROM sync_changes
 WHERE tbl IN ('roles', 'role_permissions', 'user_permission_overrides',
               'audit_logs');

-- 4. users.roleId is per-install, so it is no longer carried. The role's NAME
--    travels instead and is resolved locally on arrival.
CREATE OR REPLACE FUNCTION sync_scrub(t text) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE t
    WHEN 'users' THEN '["passwordHash","pinHash","twoFactorSecret","twoFactorRecoveryHashes","roleId"]'::jsonb
    WHEN 'branches' THEN '["kioskToken"]'::jsonb
    WHEN 'tables' THEN '["qrToken"]'::jsonb
    WHEN 'sync_state' THEN '["apiKey"]'::jsonb
    WHEN 'buzzers' THEN '["webhookSecret","deviceToken"]'::jsonb
    WHEN 'display_terminals' THEN '["token"]'::jsonb
    ELSE '[]'::jsonb
  END
$$;

-- 5. Capture: attach the role name, then scrub. Used by the trigger and by
--    sync_seed so both paths produce the same shape.
CREATE OR REPLACE FUNCTION sync_capture_row(t text, src jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE rn text; out_row jsonb := src;
BEGIN
  IF t = 'users' AND src ? 'roleId' THEN
    SELECT name INTO rn FROM roles WHERE id = src ->> 'roleId';
    IF rn IS NOT NULL THEN
      out_row := out_row || jsonb_build_object('roleName', rn);
    END IF;
  END IF;
  RETURN sync_clean_row(t, out_row);
END $$;

-- 6. Arrival: clean, then put back a LOCAL role id looked up by name.
--    STABLE, not IMMUTABLE — it reads the roles table.
CREATE OR REPLACE FUNCTION sync_prepare_row(t text, src jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE cleaned jsonb; rn text; rid text;
BEGIN
  cleaned := sync_clean_row(t, src);
  IF t <> 'users' THEN RETURN cleaned; END IF;
  -- passwordHash is NOT NULL in the schema; the synced account arrives with an
  -- unusable hash (no login until the operator sets one here) instead of
  -- failing the INSERT.
  cleaned := jsonb_set(cleaned, '{passwordHash}', '"!"');
  -- roleName survives the scrub; roleId does not.
  rn := cleaned ->> 'roleName';
  IF rn IS NULL THEN RETURN cleaned; END IF;
  SELECT id INTO rid FROM roles
   WHERE "restaurantId" = cleaned ->> 'restaurantId' AND name = rn;
  IF rid IS NULL THEN
    -- Unknown role: leave roleId absent so the NOT NULL/FK rejects the row and
    -- applyChanges reports a conflict naming the account. Guessing a role here
    -- would silently change who that person is.
    RETURN cleaned;
  END IF;
  RETURN jsonb_set(cleaned, '{roleId}', to_jsonb(rid));
END $$;

-- 7. The trigger now goes through capture, so the role name is attached at the
--    moment the row is written rather than only for rows that pass through
--    sync_prepare_row.
CREATE OR REPLACE FUNCTION sync_log_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  origin text := coalesce(current_setting('app.sync_origin', true), '');
  en boolean;
  rec jsonb;
  pkv jsonb := '{}';
  c text;
  ts timestamptz;
BEGIN
  IF origin = '__skip' THEN RETURN NULL; END IF;
  SELECT enabled INTO en FROM sync_state WHERE id = 1;
  IF NOT coalesce(en, false) THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN rec := to_jsonb(OLD); ELSE rec := to_jsonb(NEW); END IF;
  rec := sync_capture_row(TG_TABLE_NAME, rec);
  FOREACH c IN ARRAY TG_ARGV LOOP
    pkv := pkv || jsonb_build_object(c, rec -> c);
  END LOOP;
  ts := coalesce(nullif(current_setting('app.sync_ts', true), '')::timestamptz, clock_timestamp());
  INSERT INTO sync_changes (tbl, pk, "pkKey", op, row, ts, origin)
  VALUES (TG_TABLE_NAME, sync_clean_row(TG_TABLE_NAME, pkv), pkv::text,
          CASE WHEN TG_OP = 'DELETE' THEN 'D' ELSE 'U' END,
          CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE rec END,
          ts, CASE WHEN origin = '' THEN 'local' ELSE origin END);
  RETURN NULL;
END $$;

-- 8. sync_seed must produce the same shape, or a first seed would ship users
--    without roleName and they would arrive unresolvable.
CREATE OR REPLACE FUNCTION sync_seed() RETURNS void
LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.oid, c.relname,
           (SELECT string_agg(format('%L, t.%I', a.attname, a.attname), ',' ORDER BY a.attnum)
              FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum = ANY (k.conkey)) AS pkexpr
      FROM pg_class c JOIN pg_constraint k ON k.conrelid = c.oid AND k.contype = 'p'
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND sync_is_synced_table(c.relname)
  LOOP
    EXECUTE format(
      'INSERT INTO sync_changes (tbl, pk, "pkKey", op, row, ts, origin)
         SELECT %L, jsonb_build_object(%s), jsonb_build_object(%s)::text, ''U'',
                sync_capture_row(%L, to_jsonb(t)), ''epoch'', ''seed'' FROM %I t',
      r.relname, r.pkexpr, r.pkexpr, r.relname, r.relname);
  END LOOP;
  UPDATE sync_state SET seeded = true WHERE id = 1;
END $$;

-- 9. Existing log rows for users still carry a foreign roleId in their stored
--    payload. Re-shape them so a pull cannot deliver one.
UPDATE sync_changes
   SET row = sync_capture_row('users', row)
 WHERE tbl = 'users' AND row IS NOT NULL;
