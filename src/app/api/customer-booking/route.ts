import { createClient } from "@supabase/supabase-js";
import { readCustomerBookingToken } from "@/lib/customer-booking-token";
import { addDateDays, has48HoursNotice, isOpenBookingTime, isValidDateKey, londonDateKey } from "@/lib/booking-slot";
import { bookingStatusCopy, sendBookingMessage, type NotificationChannel } from "@/lib/booking-notifications";

export const dynamic = "force-dynamic";

type Booking = {
  id: string;
  customer_email: string;
  service: string;
  preferred_date: string;
  preferred_time: string;
  estimated_price: number | null;
  status: "pending" | "confirmed" | "declined" | "cancelled";
  reschedule_count: number;
  notify_email: boolean;
  notify_sms: boolean;
  customer_phone: string | null;
};

function getDatabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) return null;
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function getBooking(token: string) {
  const id = readCustomerBookingToken(token);
  const supabase = getDatabase();
  if (!id || !supabase) return null;
  const { data, error } = await supabase.from("zeina_booking_requests")
    .select("id, customer_email, customer_phone, notify_email, notify_sms, service, preferred_date, preferred_time, estimated_price, status, reschedule_count")
    .eq("id", id).maybeSingle();
  if (error || !data) return null;
  return { supabase, booking: data as Booking };
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const result = await getBooking(token);
  if (!result) return Response.json({ error: "This private booking link is invalid or has expired." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const { booking } = result;
  return Response.json({
    ok: true,
    booking: {
      service: booking.service,
      date: booking.preferred_date,
      time: booking.preferred_time,
      estimatedPrice: booking.estimated_price,
      status: booking.status,
      rescheduleCount: booking.reschedule_count,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let input: { token?: unknown; action?: unknown; date?: unknown; time?: unknown };
  try { input = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (typeof input.token !== "string" || input.token.length > 1024 || !["cancel", "reschedule"].includes(String(input.action))) {
    return Response.json({ error: "This private booking link is invalid." }, { status: 400 });
  }
  const result = await getBooking(input.token);
  if (!result) return Response.json({ error: "This private booking link is invalid or has expired." }, { status: 404 });

  const { booking, supabase } = result;
  if (booking.status !== "pending" && booking.status !== "confirmed") {
    return Response.json({ error: "Only pending or confirmed requests can be changed." }, { status: 409 });
  }
  if (input.action === "cancel") {
    if (booking.status === "confirmed" && !has48HoursNotice(booking.preferred_date, booking.preferred_time)) {
      return Response.json({ error: "This appointment is within 48 hours. Please contact the business to cancel." }, { status: 409 });
    }
    // Match the state we just checked so a concurrent admin update cannot be silently overwritten.
    const { data: cancelled, error } = await supabase.from("zeina_booking_requests").update({ status: "cancelled" })
      .eq("id", booking.id).eq("status", booking.status).select("id").maybeSingle();
    if (error) return Response.json({ error: "Could not cancel this request. Please try again." }, { status: 503 });
    if (!cancelled) return Response.json({ error: "This request changed while you were updating it. Refresh the page and try again." }, { status: 409 });

    const { subject, message } = bookingStatusCopy(booking, "cancelled");
    const recipients: Array<{ channel: NotificationChannel; recipient: string }> = [];
    if (booking.notify_email && booking.customer_email) recipients.push({ channel: "email", recipient: booking.customer_email });
    if (booking.notify_sms && booking.customer_phone) recipients.push({ channel: "sms", recipient: booking.customer_phone });
    const eventKey = "status-cancelled-" + new Date().toISOString();
    const notifications: Array<{ channel: NotificationChannel; deliveryStatus: string }> = [];

    for (const item of recipients) {
      const { data: log, error: logError } = await supabase.from("zeina_booking_notification_logs")
        .insert({
          booking_id: booking.id,
          event_key: eventKey,
          event_type: "status_update",
          appointment_status: "cancelled",
          channel: item.channel,
          recipient: item.recipient,
          delivery_status: "queued",
        })
        .select("id").single();
      if (logError || !log) {
        notifications.push({ channel: item.channel, deliveryStatus: "not logged" });
        continue;
      }

      const delivery = await sendBookingMessage(item.channel, item.recipient, subject, message);
      await supabase.from("zeina_booking_notification_logs").update({
        delivery_status: delivery.deliveryStatus,
        provider_reference: delivery.providerReference,
        error_message: delivery.errorMessage,
        sent_at: delivery.deliveryStatus === "sent" ? new Date().toISOString() : null,
      }).eq("id", log.id);
      notifications.push({ channel: item.channel, deliveryStatus: delivery.deliveryStatus });
    }

    return Response.json({ ok: true, status: "cancelled", notifications });
  }

  const date = typeof input.date === "string" && isValidDateKey(input.date) ? input.date : "";
  const time = typeof input.time === "string" && /^\d{2}:\d{2}$/.test(input.time) ? input.time : "";
  if (!date || !time || date < addDateDays(londonDateKey(), 7)) {
    return Response.json({ error: "Choose a valid appointment date at least seven days from today." }, { status: 400 });
  }
  if (!date.startsWith(booking.preferred_date.slice(0, 7))) return Response.json({ error: "A reschedule must stay within the same calendar month as the original request." }, { status: 400 });
  if (booking.reschedule_count >= 2) return Response.json({ error: "This booking has already been rescheduled twice. Contact the business if you need more help." }, { status: 409 });
  if (booking.status === "confirmed" && !has48HoursNotice(booking.preferred_date, booking.preferred_time)) {
    return Response.json({ error: "This appointment is within 48 hours. Please contact the business to reschedule." }, { status: 409 });
  }
  const { data: schedule } = await supabase.from("zeina_site_settings").select("open_days").eq("id", "availability").maybeSingle();
  if (!isOpenBookingTime(date, time, schedule?.open_days ?? [0, 1, 2, 3, 4, 5, 6])) {
    return Response.json({ error: "Choose an available day and a time between 8:00 am and 7:00 pm." }, { status: 400 });
  }
  const { data: conflict } = await supabase.from("zeina_booking_requests").select("id")
    .eq("preferred_date", date).eq("preferred_time", time).in("status", ["pending", "confirmed"]).neq("id", booking.id).limit(1);
  if (conflict?.length) return Response.json({ error: "That time has already been requested. Choose another time." }, { status: 409 });
  const { data: rescheduled, error } = await supabase.from("zeina_booking_requests").update({
    preferred_date: date, preferred_time: time, status: "pending", reschedule_count: booking.reschedule_count + 1,
  }).eq("id", booking.id).eq("status", booking.status).eq("reschedule_count", booking.reschedule_count).select("id").maybeSingle();
  if (error) {
    if (error.code === "23P01") return Response.json({ error: "That time has just been requested. Choose another time." }, { status: 409 });
    return Response.json({ error: "Could not reschedule this request. Please try again." }, { status: 503 });
  }
  if (!rescheduled) return Response.json({ error: "This request changed while you were updating it. Refresh the page and try again." }, { status: 409 });
  return Response.json({ ok: true, status: "pending" });
}
