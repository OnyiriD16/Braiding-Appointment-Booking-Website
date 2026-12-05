-- API routes use the server-only service_role key. Keep public access governed
-- by the existing RLS policies while granting the server the table privileges
-- it needs to create and manage requests, read availability, and log delivery.
grant select on public.zeina_site_settings to service_role;
grant select, insert, update on public.zeina_booking_requests to service_role;
grant select, insert, update on public.zeina_booking_notification_logs to service_role;
