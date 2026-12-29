import { createClient } from "@supabase/supabase-js";
import { readCustomerBookingToken } from "@/lib/customer-booking-token";
import { addDateDays, has48HoursNotice, isOpenBookingTime, isValidDateKey, londonDateKey } from "@/lib/booking-slot";
import { bookingStatusCopy, sendBookingMessage, type NotificationChannel } from "@/lib/booking-notifications";

export const dynamic = "force-dynamic";

const stripeHeaders = (secret: string) => ({ Authorization: `Bearer ${secret}` });
type Booking = {
  id: string;
  customer_email: string;
  service: string;
  preferred_date: string;
  preferred_time: string;
  estimated_price: number | null;
  status: "pending" | "confirmed" | "declined" | "cancelled";
  deposit_status: "not_requested" | "unpaid" | "paid" | "expired";
  stripe_checkout_session_id: string | null;
  stripe_checkout_url: string | null;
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
    .select("id, customer_email, customer_phone, notify_email, notify_sms, service, preferred_date, preferred_time, estimated_price, status, deposit_status, stripe_checkout_session_id, stripe_checkout_url, reschedule_count")
    .eq("id", id).maybeSingle();
  if (error || !data) return null;
  return { supabase, booking: data as Booking };
}

async function getStripeSession(secret: string, sessionId: string) {
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: stripeHeaders(secret), signal: AbortSignal.timeout(15000),
  });
  const result = await response.json() as {
    id?: string;
    url?: string;
    status?: string;
    payment_status?: string;
    metadata?: { booking_id?: string };
    error?: { message?: string };
  };
  return { response, result };
}

async function createCheckout(request: Request, booking: Booking, token: string) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecret?.startsWith("sk_test_")) return Response.json({ error: "Sandbox payments are not configured." }, { status: 503 });
  if (booking.status !== "confirmed") return Response.json({ error: "Payment is available after the booking is confirmed." }, { status: 409 });

  if (booking.stripe_checkout_session_id) {
    try {
      const { response, result } = await getStripeSession(stripeSecret, booking.stripe_checkout_session_id);
      if (response.ok && result.id === booking.stripe_checkout_session_id && result.metadata?.booking_id === booking.id) {
        if (result.payment_status === "paid") {
          const current = await getBooking(token);
          if (current) await current.supabase.from("zeina_booking_requests").update({ deposit_status: "paid" }).eq("id", booking.id);
          return Response.json({ ok: true, paid: true, checkoutUrl: null });
        }
        if (result.status === "open" && result.url) return Response.json({ ok: true, paid: false, checkoutUrl: result.url });
      }
    } catch {
      return Response.json({ error: "Could not check the existing test checkout. Please try again." }, { status: 502 });
    }
  }

  const amount = Number.parseInt(process.env.STRIPE_DEPOSIT_AMOUNT_PENCE ?? "1000", 10);
  if (!Number.isInteger(amount) || amount < 50 || amount > 1_000_000) return Response.json({ error: "The Sandbox deposit amount is not configured correctly." }, { status: 503 });
  const origin = new URL(request.url).origin;
  const customerPage = `${origin}/customer-booking?token=${encodeURIComponent(token)}`;
  const body = new URLSearchParams({
    mode: "payment",
    "line_items[0][price_data][currency]": "gbp",
    "line_items[0][price_data][unit_amount]": String(amount),
    "line_items[0][price_data][product_data][name]": "Appointment deposit (Sandbox)",
    "line_items[0][price_data][product_data][description]": `Deposit for ${booking.service}`,
    "line_items[0][quantity]": "1",
    customer_email: booking.customer_email,
    "metadata[booking_id]": booking.id,
    "metadata[environment]": "test",
    success_url: `${customerPage}&payment=success`,
    cancel_url: `${customerPage}&payment=cancelled`,
  });
  try {
    const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { ...stripeHeaders(stripeSecret), "Content-Type": "application/x-www-form-urlencoded" }, body,
      signal: AbortSignal.timeout(15000),
    });
    const session = await response.json() as { id?: string; url?: string; error?: { message?: string } };
    if (!response.ok || !session.id || !session.url) return Response.json({ error: session.error?.message ?? "Could not start the Sandbox checkout." }, { status: 502 });
    const current = await getBooking(token);
    if (!current) return Response.json({ error: "The private booking link could not be verified." }, { status: 401 });
    const { error } = await current.supabase.from("zeina_booking_requests").update({
      stripe_checkout_session_id: session.id,
      stripe_checkout_url: session.url,
      deposit_status: "unpaid",
    }).eq("id", booking.id);
    if (error) return Response.json({ error: "Checkout was started, but its status could not be saved." }, { status: 503 });
    return Response.json({ ok: true, paid: false, checkoutUrl: session.url });
  } catch {
    return Response.json({ error: "Stripe could not be reached. Please try again." }, { status: 502 });
  }
}

async function refreshPayment(token: string, booking: Booking) {
  if (!booking.stripe_checkout_session_id) return Response.json({ error: "No checkout has been started yet." }, { status: 409 });
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecret?.startsWith("sk_test_")) return Response.json({ error: "Sandbox payments are not configured." }, { status: 503 });
  try {
    const { response, result } = await getStripeSession(stripeSecret, booking.stripe_checkout_session_id);
    if (!response.ok || result.id !== booking.stripe_checkout_session_id || result.metadata?.booking_id !== booking.id) {
      return Response.json({ error: result.error?.message ?? "Could not check this Sandbox payment." }, { status: 502 });
    }
    const depositStatus = result.payment_status === "paid" ? "paid" : result.status === "expired" ? "expired" : "unpaid";
    const current = await getBooking(token);
    if (!current) return Response.json({ error: "The private booking link could not be verified." }, { status: 401 });
    const { error } = await current.supabase.from("zeina_booking_requests").update({ deposit_status: depositStatus }).eq("id", booking.id);
    if (error) return Response.json({ error: "Payment was checked but the status could not be saved." }, { status: 503 });
    return Response.json({ ok: true, depositStatus });
  } catch {
    return Response.json({ error: "Stripe could not be reached. Please try again." }, { status: 502 });
  }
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
      depositStatus: booking.deposit_status,
      rescheduleCount: booking.reschedule_count,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let input: { token?: unknown; action?: unknown; date?: unknown; time?: unknown };
  try { input = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (typeof input.token !== "string" || input.token.length > 1024 || !["checkout", "refresh", "cancel", "reschedule"].includes(String(input.action))) {
    return Response.json({ error: "This private booking link is invalid." }, { status: 400 });
  }
  const result = await getBooking(input.token);
  if (!result) return Response.json({ error: "This private booking link is invalid or has expired." }, { status: 404 });
  if (input.action === "checkout") return createCheckout(request, result.booking, input.token);
  if (input.action === "refresh") return refreshPayment(input.token, result.booking);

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
    deposit_status: booking.status === "confirmed" ? "not_requested" : booking.deposit_status,
    stripe_checkout_session_id: booking.status === "confirmed" ? null : booking.stripe_checkout_session_id,
    stripe_checkout_url: booking.status === "confirmed" ? null : booking.stripe_checkout_url,
  }).eq("id", booking.id).eq("status", booking.status).eq("reschedule_count", booking.reschedule_count).select("id").maybeSingle();
  if (error) {
    if (error.code === "23P01") return Response.json({ error: "That time has just been requested. Choose another time." }, { status: 409 });
    return Response.json({ error: "Could not reschedule this request. Please try again." }, { status: 503 });
  }
  if (!rescheduled) return Response.json({ error: "This request changed while you were updating it. Refresh the page and try again." }, { status: 409 });
  return Response.json({ ok: true, status: "pending" });
}
