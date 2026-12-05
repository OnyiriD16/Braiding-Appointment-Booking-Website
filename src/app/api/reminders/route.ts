import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { reminderCopy, sendBookingMessage, type NotificationChannel } from "@/lib/booking-notifications";

export const dynamic = "force-dynamic";

function matchesSecret(provided: string | null, expected: string) {
  if (!provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function londonClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    hour: Number(values.hour),
    tomorrow: new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + 1)).toISOString().slice(0, 10),
  };
}

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) return Response.json({ error: "Reminder scheduler is not configured." }, { status: 503 });
  if (!matchesSecret(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null, expectedSecret)) {
    return Response.json({ error: "Not authorised." }, { status: 401 });
  }
  const clock = londonClock();
  if (clock.hour !== 9) return Response.json({ ok: true, skipped: true, reason: "Reminders run at 9 a.m. UK local time." });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return Response.json({ error: "Reminder database access is not configured." }, { status: 503 });

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const date = clock.tomorrow;
  const { data: bookings, error } = await supabase.from("zeina_booking_requests")
    .select("id, customer_email, customer_phone, notify_email, notify_sms, service, preferred_date, preferred_time")
    .eq("status", "confirmed").eq("preferred_date", date);
  if (error) return Response.json({ error: "Could not load tomorrow’s confirmed appointments." }, { status: 503 });

  let sent = 0;
  let failed = 0;
  for (const booking of bookings ?? []) {
    const copy = reminderCopy(booking);
    const channels: Array<{ channel: NotificationChannel; recipient: string }> = [];
    if (booking.notify_email && booking.customer_email) channels.push({ channel: "email", recipient: booking.customer_email });
    if (booking.notify_sms && booking.customer_phone) channels.push({ channel: "sms", recipient: booking.customer_phone });
    for (const item of channels) {
      const eventKey = `reminder-${date}`;
      const { data: previous } = await supabase.from("zeina_booking_notification_logs")
        .select("id, delivery_status").eq("booking_id", booking.id).eq("event_key", eventKey).eq("channel", item.channel).maybeSingle();
      if (previous?.delivery_status === "sent") continue;
      const { data: log, error: logError } = previous
        ? await supabase.from("zeina_booking_notification_logs").update({ delivery_status: "queued", error_message: null }).eq("id", previous.id).select("id").single()
        : await supabase.from("zeina_booking_notification_logs").insert({
        booking_id: booking.id,
        event_key: eventKey,
        event_type: "appointment_reminder",
        appointment_status: "confirmed",
        channel: item.channel,
        recipient: item.recipient,
        delivery_status: "queued",
      }).select("id").single();
      if (logError || !log) { failed += 1; continue; }
      const result = await sendBookingMessage(item.channel, item.recipient, copy.subject, copy.message);
      await supabase.from("zeina_booking_notification_logs").update({
        delivery_status: result.deliveryStatus,
        provider_reference: result.providerReference,
        error_message: result.errorMessage,
        sent_at: result.deliveryStatus === "sent" ? new Date().toISOString() : null,
      }).eq("id", log.id);
      if (result.deliveryStatus === "sent") sent += 1;
      else failed += 1;
    }
  }
  return Response.json({ ok: true, date, sent, failed });
}
