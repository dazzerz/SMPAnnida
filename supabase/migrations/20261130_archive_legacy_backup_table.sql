-- Fix #5: Move legacy backup table students_bak_20261003 out of the PostgREST-exposed
-- public schema into a private archive schema (zero data loss, removed from public API).

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC, anon, authenticated;

ALTER TABLE IF EXISTS public.students_bak_20261003 SET SCHEMA archive;
