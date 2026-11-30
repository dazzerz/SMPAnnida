-- Fix #4: Harden SECURITY DEFINER RPCs and drop legacy guest_get_totals
-- 1. Drop legacy guest_get_totals RPC (hardcoded password 'annidasetu', unused after guest-mode removal)
DROP FUNCTION IF EXISTS public.guest_get_totals(text, integer, integer);

-- 2. Lock down send_daily_wa_report (cron/postgres only; prevent anon/authenticated financial exfiltration)
REVOKE ALL ON FUNCTION public.send_daily_wa_report(text, text, text) FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.send_daily_wa_report(text, text, text) SET search_path = public;

-- 3. Lock down get_class_ranking (authenticated only, pin search_path)
REVOKE ALL ON FUNCTION public.get_class_ranking(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_class_ranking(text, text, text) TO authenticated;
ALTER FUNCTION public.get_class_ranking(text, text, text) SET search_path = public;

REVOKE ALL ON FUNCTION public.get_class_ranking(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_class_ranking(uuid, uuid, text) TO authenticated;
ALTER FUNCTION public.get_class_ranking(uuid, uuid, text) SET search_path = public;

-- 4. Lock down delete_my_account (authenticated only)
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

-- 5. Lock down SECURITY DEFINER trigger functions & pin search_path
REVOKE ALL ON FUNCTION public.create_default_categories() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.create_default_categories() SET search_path = public;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.handle_new_user() SET search_path = public;
