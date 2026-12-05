alter table public.zeina_booking_requests
  drop constraint if exists zeina_booking_requests_reschedule_count_check;

alter table public.zeina_booking_requests
  add constraint zeina_booking_requests_reschedule_count_check
  check (reschedule_count between 0 and 2);
