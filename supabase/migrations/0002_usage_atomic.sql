-- Atomic quota consumption: per-user and global daily counters.
-- The global counter is a sentinel row in usage with the nil uuid.
-- SECURITY INVOKER (default): only callers that can write usage (service role) succeed.
create or replace function public.consume_draft_quota(
  p_user uuid, p_day date, p_user_limit int, p_global_limit int
) returns boolean
language plpgsql
set search_path = public
as $$
declare
  nil constant uuid := '00000000-0000-0000-0000-000000000000';
  g int;
  u int;
begin
  -- Reserve a global slot first (atomic: the WHERE guards the increment).
  insert into usage (user_id, day, count) values (nil, p_day, 1)
  on conflict (user_id, day) do update set count = usage.count + 1
    where usage.count < p_global_limit
  returning count into g;
  if g is null then
    return false;
  end if;

  insert into usage (user_id, day, count) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set count = usage.count + 1
    where usage.count < p_user_limit
  returning count into u;
  if u is null then
    -- Per-user cap hit: give the global slot back.
    update usage set count = count - 1 where user_id = nil and day = p_day;
    return false;
  end if;
  return true;
end;
$$;

revoke execute on function public.consume_draft_quota(uuid, date, int, int) from public, anon, authenticated;
grant execute on function public.consume_draft_quota(uuid, date, int, int) to service_role;
