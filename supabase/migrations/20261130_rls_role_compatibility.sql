-- Ensure zero functional regression after closing anon/broad RLS policies:
-- 1. Students can view their own attendance_students records (js/student/dashboard.js)
-- 2. Staff roles (admin, teacher, finance, pembina) can view profiles for teacher name lookup
--    (js/academic/jurnal.js, js/academic/teacher-attendance.js, js/finance/syahriah.js)
-- 3. Finance role can view teacher_attendance for syahriah/payroll calculation (js/finance/syahriah.js)

DROP POLICY IF EXISTS "attendance_students_student_own_select" ON public.attendance_students;
CREATE POLICY "attendance_students_student_own_select"
  ON public.attendance_students
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = attendance_students.student_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "profiles_staff_select" ON public.profiles;
CREATE POLICY "profiles_staff_select"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    get_my_role() = ANY (ARRAY['admin'::text, 'teacher'::text, 'finance'::text, 'pembina'::text])
  );

DROP POLICY IF EXISTS "teacher_attendance_finance_select" ON public.teacher_attendance;
CREATE POLICY "teacher_attendance_finance_select"
  ON public.teacher_attendance
  FOR SELECT
  TO authenticated
  USING (
    get_my_role() = 'finance'::text
  );
