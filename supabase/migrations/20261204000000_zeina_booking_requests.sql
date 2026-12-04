create table if not exists public.zeina_booking_requests (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(trim(customer_name)) between 1 and 120),
  customer_email text not null check (char_length(customer_email) <= 254),
  customer_phone text,
  customer_whatsapp text,
  service text not null check (char_length(trim(service)) between 1 and 120),
  size text,
  addons text[] not null default '{}',
  estimated_price numeric(10, 2) check (estimated_price is null or estimated_price >= 0),
  hair_colour text,
  hair_colour_custom text,
  location_type text not null check (location_type in ('studio', 'home')),
  address text,
  preferred_date date not null,
  preferred_time time not null,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zeina_home_request_has_address check (location_type <> 'home' or nullif(trim(address), '') is not null)
);

create index if not exists zeina_booking_requests_created_at_idx
  on public.zeina_booking_requests (created_at desc);

alter table public.zeina_booking_requests enable row level security;

create policy "Public can submit pending booking requests"
on public.zeina_booking_requests for insert
to anon, authenticated
with check (status = 'pending');

create policy "Braids by Zeina admin can view booking requests"
on public.zeina_booking_requests for select
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com');

create policy "Braids by Zeina admin can update booking requests"
on public.zeina_booking_requests for update
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com')
with check ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com');

grant insert on public.zeina_booking_requests to anon, authenticated;
grant select, update on public.zeina_booking_requests to authenticated;
