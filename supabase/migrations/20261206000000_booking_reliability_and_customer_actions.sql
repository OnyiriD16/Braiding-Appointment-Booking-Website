alter table public.zeina_booking_requests
  add column if not exists is_test boolean not null default false,
  add column if not exists reschedule_count smallint not null default 0;

alter table public.zeina_booking_requests
  drop constraint if exists zeina_booking_requests_reschedule_count_check;
alter table public.zeina_booking_requests
  add constraint zeina_booking_requests_reschedule_count_check check (reschedule_count between 0 and 2);

-- Preserve existing rows as regular requests. Known sample rows can be marked
-- individually after an admin verifies them; broad backfills could mislabel new bookings.

create table if not exists public.zeina_booking_request_rate_limits (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  updated_at timestamptz not null default now()
);

alter table public.zeina_booking_request_rate_limits enable row level security;
revoke all on public.zeina_booking_request_rate_limits from public, anon, authenticated;
grant all on public.zeina_booking_request_rate_limits to service_role;

create or replace function public.consume_zeina_booking_request_rate_limit(
  p_fingerprint text,
  p_max_requests integer default 5,
  p_window_seconds integer default 3600,
  p_now timestamptz default now()
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  allowed boolean;
begin
  if p_fingerprint !~ '^[0-9a-f]{64}$' or p_max_requests < 1 or p_max_requests > 30 or p_window_seconds < 1 or p_window_seconds > 86400 then
    return false;
  end if;

  insert into public.zeina_booking_request_rate_limits as rate_limit (fingerprint, window_started_at, request_count)
  values (p_fingerprint, p_now, 1)
  on conflict (fingerprint) do update set
    window_started_at = case
      when rate_limit.window_started_at <= p_now - make_interval(secs => p_window_seconds) then p_now
      else rate_limit.window_started_at
    end,
    request_count = case
      when rate_limit.window_started_at <= p_now - make_interval(secs => p_window_seconds) then 1
      else rate_limit.request_count + 1
    end,
    updated_at = p_now
  returning request_count <= p_max_requests into allowed;

  return coalesce(allowed, false);
end;
$$;

revoke all on function public.consume_zeina_booking_request_rate_limit(text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_zeina_booking_request_rate_limit(text, integer, integer, timestamptz) to service_role;

create or replace function public.prevent_zeina_booking_slot_collision()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status in ('pending', 'confirmed') then
    perform pg_advisory_xact_lock(hashtextextended(new.preferred_date::text || '/' || new.preferred_time::text, 0));
    if exists (
      select 1 from public.zeina_booking_requests existing
      where existing.preferred_date = new.preferred_date
        and existing.preferred_time = new.preferred_time
        and existing.status in ('pending', 'confirmed')
        and existing.id is distinct from new.id
    ) then
      raise exception 'That appointment time has already been requested.' using errcode = '23P01';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists zeina_booking_slot_collision on public.zeina_booking_requests;
create trigger zeina_booking_slot_collision
before insert or update of preferred_date, preferred_time, status on public.zeina_booking_requests
for each row execute function public.prevent_zeina_booking_slot_collision();
