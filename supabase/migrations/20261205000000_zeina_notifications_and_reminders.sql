alter table public.zeina_booking_requests
  add column if not exists notify_email boolean not null default true,
  add column if not exists notify_sms boolean not null default false,
  add column if not exists sms_consent_at timestamptz,
  add column if not exists deposit_status text not null default 'not_requested' check (deposit_status in ('not_requested', 'unpaid', 'paid', 'expired')),
  add column if not exists stripe_checkout_session_id text,
  add column if not exists stripe_checkout_url text;

create table if not exists public.zeina_booking_notification_logs (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.zeina_booking_requests(id) on delete cascade,
  event_key text not null,
  event_type text not null check (event_type in ('status_update', 'appointment_reminder')),
  appointment_status text check (appointment_status in ('confirmed', 'declined', 'cancelled')),
  channel text not null check (channel in ('email', 'sms')),
  recipient text not null,
  delivery_status text not null check (delivery_status in ('queued', 'sent', 'failed', 'skipped')),
  provider_reference text,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (booking_id, event_key, channel)
);

create index if not exists zeina_booking_notification_logs_created_at_idx
  on public.zeina_booking_notification_logs (created_at desc);

drop policy if exists "Braids by Zeina admin can view booking requests" on public.zeina_booking_requests;
create policy "Braids by Zeina admin can view booking requests"
on public.zeina_booking_requests for select
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists "Braids by Zeina admin can update booking requests" on public.zeina_booking_requests;
create policy "Braids by Zeina admin can update booking requests"
on public.zeina_booking_requests for update
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2')
with check ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists "Braids by Zeina admin can update availability" on public.zeina_site_settings;
create policy "Braids by Zeina admin can update availability"
on public.zeina_site_settings for update
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2')
with check ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2');

alter table public.zeina_booking_notification_logs enable row level security;

drop policy if exists "Braids by Zeina admin can view notification history" on public.zeina_booking_notification_logs;
create policy "Braids by Zeina admin can view notification history"
on public.zeina_booking_notification_logs for select
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists "Braids by Zeina admin can create notification history" on public.zeina_booking_notification_logs;
create policy "Braids by Zeina admin can create notification history"
on public.zeina_booking_notification_logs for insert
to authenticated
with check ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists "Braids by Zeina admin can update notification history" on public.zeina_booking_notification_logs;
create policy "Braids by Zeina admin can update notification history"
on public.zeina_booking_notification_logs for update
to authenticated
using ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2')
with check ((select auth.jwt() ->> 'email') = 'daniel.onyiri@outlook.com' and (select auth.jwt() ->> 'aal') = 'aal2');

grant select, insert, update on public.zeina_booking_notification_logs to authenticated;
