create table if not exists public.zeina_site_settings (
  id text primary key check (id = 'availability'),
  open_days smallint[] not null default array[0,1,2,3,4,5,6]::smallint[],
  updated_at timestamptz not null default now(),
  constraint zeina_site_settings_days_count check (cardinality(open_days) between 1 and 7),
  constraint zeina_site_settings_day_values check (open_days <@ array[0,1,2,3,4,5,6]::smallint[])
);

insert into public.zeina_site_settings (id, open_days)
values ('availability', array[0,1,2,3,4,5,6]::smallint[])
on conflict (id) do nothing;

alter table public.zeina_site_settings enable row level security;

drop policy if exists "Public can view booking availability" on public.zeina_site_settings;
create policy "Public can view booking availability"
on public.zeina_site_settings for select
to anon, authenticated
using (true);

drop policy if exists "Braids by Zeina admin can update availability" on public.zeina_site_settings;
create policy "Braids by Zeina admin can update availability"
on public.zeina_site_settings for update
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com')
with check ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com');

grant select on public.zeina_site_settings to anon, authenticated;
grant update on public.zeina_site_settings to authenticated;
