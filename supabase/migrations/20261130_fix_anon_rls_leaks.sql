-- Fix #2: Remove lingering permissive anon/public RLS policies that exposed
-- attendance_students (ALL), budgets (SELECT), categories (SELECT), and profiles (SELECT)
-- to unauthenticated (anon) requests.
-- Authenticated RBAC policies already exist on all four tables.

DROP POLICY IF EXISTS "Allow ALL for anon users" ON public.attendance_students;
DROP POLICY IF EXISTS "Public can view all budgets" ON public.budgets;
DROP POLICY IF EXISTS "Public can view all categories" ON public.categories;
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;
