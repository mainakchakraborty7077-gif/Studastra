-- OPTIONAL. Only powers the per-student usage numbers on Admin → Ask Cosmo.
-- DPP, Quiz, Question Bank and Progress need NO SQL: they run on the existing
-- tests / test_questions / test_answers / test_attempts tables (supabase/tests.sql).
--
-- Run order in the Supabase SQL Editor:
--   1. supabase/ai_usage.sql   (creates public.ai_usage; not run yet on the live project)
--   2. this file
-- Safe to re-run.

-- Admin-only summary of Ask Cosmo usage for the last p_days days (India time).
-- Returns one row per student per day; nothing for non-admins.
create or replace function public.ai_usage_admin_overview(p_days integer default 14)
returns table(day date, user_id uuid, display_name text, email text, count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select u.day, u.user_id, p.display_name, p.email, u.count
  from public.ai_usage u
  left join public.profiles p on p.id = u.user_id
  where (select public.is_admin())
    and u.day >= (now() at time zone 'Asia/Kolkata')::date - greatest(1, least(p_days, 90)) + 1
  order by u.day desc, u.count desc;
$$;

revoke all on function public.ai_usage_admin_overview(integer) from public, anon;
grant execute on function public.ai_usage_admin_overview(integer) to authenticated;
