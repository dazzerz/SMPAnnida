-- Fix #7: Move PPDB NIK encryption (biodata_siswa.nik) to server-side PostgreSQL pgcrypto + Supabase Vault
-- Eliminates client-side key exposure in public JS bundles and adds authenticated AES-256 OpenPGP encryption.

-- 1. Widen biodata_siswa.nik from varchar(16) to text to store server-side ciphertext ('pgc:<base64>')
DROP TRIGGER IF EXISTS trg_encrypt_biodata_nik ON public.biodata_siswa;
ALTER TABLE public.biodata_siswa
  ALTER COLUMN nik TYPE text;

-- 2. Provision a 256-bit random encryption key in Supabase Vault (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'ppdb_nik_encryption_key') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'ppdb_nik_encryption_key',
      'Server-side AES-256 key for encrypting public.biodata_siswa.nik'
    );
  END IF;
END $$;

-- 3. Safe internal per-row decrypt helper (prevents one malformed row from breaking batch export)
CREATE OR REPLACE FUNCTION public.try_decrypt_pgc_nik(p_raw text, p_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF p_raw IS NULL OR btrim(p_raw) = '' THEN
    RETURN NULL;
  END IF;
  IF p_raw LIKE 'pgc:%' THEN
    RETURN extensions.pgp_sym_decrypt(decode(substring(p_raw FROM 5), 'base64'), p_key);
  END IF;
  RETURN p_raw;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.try_decrypt_pgc_nik(text, text) FROM PUBLIC, anon, authenticated;

-- 4. Trigger function to automatically encrypt biodata_siswa.nik on INSERT / UPDATE
CREATE OR REPLACE FUNCTION public.encrypt_biodata_nik_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_key text;
BEGIN
  IF NEW.nik IS NULL OR btrim(NEW.nik) = '' THEN
    RETURN NEW;
  END IF;

  -- Only skip re-encryption on UPDATE when the ciphertext column is unchanged;
  -- never blindly trust a client-supplied 'pgc:' prefix on INSERT or modified UPDATE.
  IF TG_OP = 'UPDATE' AND NEW.nik IS NOT DISTINCT FROM OLD.nik AND NEW.nik LIKE 'pgc:%' THEN
    RETURN NEW;
  END IF;

  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets
  WHERE name = 'ppdb_nik_encryption_key'
  LIMIT 1;

  IF v_key IS NULL OR v_key = '' THEN
    RAISE EXCEPTION 'Server misconfigured: ppdb_nik_encryption_key missing from vault.secrets';
  END IF;

  NEW.nik := 'pgc:' || encode(
    extensions.pgp_sym_encrypt(btrim(NEW.nik), v_key, 'cipher-algo=aes256'),
    'base64'
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.encrypt_biodata_nik_trigger() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_encrypt_biodata_nik
  BEFORE INSERT OR UPDATE OF nik
  ON public.biodata_siswa
  FOR EACH ROW
  EXECUTE FUNCTION public.encrypt_biodata_nik_trigger();

-- 5. Backfill existing plaintext rows so all stored NIK values are encrypted at rest
UPDATE public.biodata_siswa
SET nik = nik
WHERE nik IS NOT NULL
  AND btrim(nik) <> ''
  AND nik NOT LIKE 'pgc:%'
  AND nik NOT LIKE 'U2FsdGVkX1%';

-- 6. Authorized server-side decryption RPC (single pendaftaran)
CREATE OR REPLACE FUNCTION public.decrypt_biodata_nik(p_pendaftaran_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_role text;
  v_is_owner boolean;
  v_raw text;
  v_key text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_role := public.get_my_role();
  SELECT EXISTS (
    SELECT 1 FROM public.pendaftaran p
    WHERE p.id = p_pendaftaran_id AND p.user_id = auth.uid()
  ) INTO v_is_owner;

  IF NOT COALESCE(
    v_is_owner OR (v_role = ANY (ARRAY['admin'::text, 'panitia_ppdb'::text, 'pembina'::text])),
    false
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT b.nik INTO v_raw
  FROM public.biodata_siswa b
  WHERE b.pendaftaran_id = p_pendaftaran_id
  LIMIT 1;

  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    RETURN NULL;
  END IF;

  IF v_raw LIKE 'pgc:%' THEN
    SELECT decrypted_secret INTO v_key
    FROM vault.decrypted_secrets
    WHERE name = 'ppdb_nik_encryption_key'
    LIMIT 1;
    IF v_key IS NULL OR v_key = '' THEN
      RAISE EXCEPTION 'Server misconfigured: ppdb_nik_encryption_key missing from vault.secrets';
    END IF;
    RETURN public.try_decrypt_pgc_nik(v_raw, v_key);
  END IF;

  RETURN v_raw;
END;
$$;

REVOKE ALL ON FUNCTION public.decrypt_biodata_nik(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decrypt_biodata_nik(uuid) TO authenticated;

-- 7. Authorized server-side batch decryption RPC (for admin/staff Excel export)
CREATE OR REPLACE FUNCTION public.decrypt_biodata_niks(p_pendaftaran_ids uuid[])
RETURNS TABLE (pendaftaran_id uuid, nik text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_role text;
  v_key text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_role := public.get_my_role();
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets
  WHERE name = 'ppdb_nik_encryption_key'
  LIMIT 1;

  IF v_key IS NULL OR v_key = '' THEN
    RAISE EXCEPTION 'Server misconfigured: ppdb_nik_encryption_key missing from vault.secrets';
  END IF;

  RETURN QUERY
  SELECT
    b.pendaftaran_id,
    public.try_decrypt_pgc_nik(b.nik, v_key) AS nik
  FROM public.biodata_siswa b
  JOIN public.pendaftaran p ON p.id = b.pendaftaran_id
  WHERE b.pendaftaran_id = ANY (p_pendaftaran_ids)
    AND (
      p.user_id = auth.uid()
      OR v_role = ANY (ARRAY['admin'::text, 'panitia_ppdb'::text, 'pembina'::text])
    );
END;
$$;

REVOKE ALL ON FUNCTION public.decrypt_biodata_niks(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decrypt_biodata_niks(uuid[]) TO authenticated;
