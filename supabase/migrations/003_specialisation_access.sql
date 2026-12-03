-- MET Academy — Specialisations and per-user access rights.
-- Run after 002. Safe to re-run. Additive: the current student backend keeps working,
-- but it does NOT enforce user_access yet, so keep new videos unpublished until it does.
--
-- Rollback:
--   DROP TABLE public.user_access;
--   ALTER TABLE public.modules DROP CONSTRAINT modules_type_order_unique;
--   ALTER TABLE public.modules DROP CONSTRAINT modules_module_type_check;
--   (UNIQUE (order_index) can only be restored if no number is used twice.)

BEGIN;

-- 1. modules.module_type exists in production but was never in a migration.
ALTER TABLE public.modules
  ADD COLUMN IF NOT EXISTS module_type text NOT NULL DEFAULT 'full-body';

-- 2. Replace any check on module_type, and any unique rule on order_index alone,
--    whatever the constraints are called.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.modules'::regclass
      AND (
        (con.contype = 'c' AND con.conkey = ARRAY[(
          SELECT attnum FROM pg_attribute
          WHERE attrelid = 'public.modules'::regclass AND attname = 'module_type')])
        OR
        (con.contype = 'u' AND con.conkey = ARRAY[(
          SELECT attnum FROM pg_attribute
          WHERE attrelid = 'public.modules'::regclass AND attname = 'order_index')])
      )
  LOOP
    EXECUTE format('ALTER TABLE public.modules DROP CONSTRAINT %I', c.conname);
  END LOOP;

  -- The same rule may exist as a plain unique index instead of a constraint.
  FOR c IN
    SELECT i.indexrelid::regclass::text AS conname
    FROM pg_index i
    WHERE i.indrelid = 'public.modules'::regclass
      AND i.indisunique AND NOT i.indisprimary
      AND i.indkey::text = (
        SELECT attnum::text FROM pg_attribute
        WHERE attrelid = 'public.modules'::regclass AND attname = 'order_index')
  LOOP
    EXECUTE 'DROP INDEX ' || c.conname;
  END LOOP;
END $$;

ALTER TABLE public.modules
  ADD CONSTRAINT modules_module_type_check CHECK (
    module_type IN ('full-body', 'full-face', 'scar-recovery', 'lymphatic-preop', 'nurse-360')
  );

-- Numbering is per specialisation.
ALTER TABLE public.modules DROP CONSTRAINT IF EXISTS modules_type_order_unique;
ALTER TABLE public.modules
  ADD CONSTRAINT modules_type_order_unique UNIQUE (module_type, order_index);

-- 3. Who has acquired what. 'week' unlocks all four specialisations.
DO $$
BEGIN
  IF to_regclass('public.user_access') IS NULL THEN
    CREATE TABLE public.user_access (
      user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      access_type text NOT NULL CHECK (
        access_type IN ('week', 'full-body', 'full-face', 'scar-recovery', 'lymphatic-preop')
      ),
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, access_type)
    );

    -- First run only: accounts that already exist get Full Body only.
    -- Individual rights can then be changed in the admin portal (Users > Access).
    INSERT INTO public.user_access (user_id, access_type)
    SELECT id, 'full-body' FROM public.users;
  END IF;
END $$;

ALTER TABLE public.user_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_access FROM anon, authenticated;
GRANT ALL ON TABLE public.user_access TO service_role;

COMMIT;

-- Make the API see the new table immediately.
NOTIFY pgrst, 'reload schema';
