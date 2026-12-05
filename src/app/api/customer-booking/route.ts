import { createClient } from "@supabase/supabase-js";
import { readCustomerBookingToken } from "@/lib/customer-booking-token";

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
    .select("id, customer_email, service, preferred_date, preferred_time, estimated_price, status, deposit_status, stripe_checkout_session_id, stripe_checkout_url")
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
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let input: { token?: unknown; action?: unknown };
  try { input = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (typeof input.token !== "string" || input.token.length > 1024 || (input.action !== "checkout" && input.action !== "refresh")) {
    return Response.json({ error: "This private booking link is invalid." }, { status: 400 });
  }
  const result = await getBooking(input.token);
  if (!result) return Response.json({ error: "This private booking link is invalid or has expired." }, { status: 404 });
  return input.action === "checkout"
    ? createCheckout(request, result.booking, input.token)
    : refreshPayment(input.token, result.booking);
}
