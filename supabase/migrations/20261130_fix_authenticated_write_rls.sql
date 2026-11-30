-- Fix #3: Remove overly-permissive authenticated ALL (USING true) policies on
-- academic_years, class_schedules, and teacher_attendance.
-- Proper role-scoped SELECT and WRITE policies already exist on all three tables.

DROP POLICY IF EXISTS "authenticated_all_academic_years" ON public.academic_years;
DROP POLICY IF EXISTS "authenticated_all_class_schedules" ON public.class_schedules;
DROP POLICY IF EXISTS "Enable all operations" ON public.teacher_attendance;
