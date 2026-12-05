import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "daniel.onyiri@outlook.com";
const stripeHeaders = (secret: string) => ({ Authorization: `Bearer ${secret}` });

async function getAdminClient(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!url || !key || !token) return { error: "Sign in as the authorised admin to manage deposits.", status: 401 as const };
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || data.user?.email?.toLowerCase() !== ADMIN_EMAIL) return { error: "This admin account is not authorised.", status: 403 as const };
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(token);
  if (assuranceError) return { error: "Could not verify your admin security level. Sign in again and enter your current authenticator code.", status: 403 as const };
  if (assurance?.currentLevel !== "aal2") return { error: "Verify your authenticator code before managing deposits.", status: 403 as const };
  return { supabase, status: 200 as const };
}

export async function POST(request: Request) {
  const admin = await getAdminClient(request);
  if (!admin.supabase) return Response.json({ error: admin.error }, { status: admin.status });
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecret?.startsWith("sk_test_")) {
    return Response.json({ error: "Stripe test mode is not configured. Live Stripe keys are not accepted for this site." }, { status: 503 });
  }

  let input: { bookingId?: unknown; action?: unknown };
  try { input = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (typeof input.bookingId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.bookingId) || (input.action !== "create" && input.action !== "refresh")) {
    return Response.json({ error: "Choose a valid booking and deposit action." }, { status: 400 });
  }

  const { data: booking, error: bookingError } = await admin.supabase.from("zeina_booking_requests")
    .select("id, customer_email, service, estimated_price, status, stripe_checkout_session_id")
    .eq("id", input.bookingId).maybeSingle();
  if (bookingError || !booking) return Response.json({ error: "Booking not found." }, { status: 404 });
  if (booking.status !== "confirmed") return Response.json({ error: "Confirm the booking before creating a deposit link." }, { status: 409 });

  if (input.action === "create") {
    const amount = Number.parseInt(process.env.STRIPE_DEPOSIT_AMOUNT_PENCE ?? "1000", 10);
    if (!Number.isInteger(amount) || amount < 50 || amount > 1_000_000) return Response.json({ error: "The test deposit amount is not configured correctly." }, { status: 503 });
    const origin = new URL(request.url).origin;
    const body = new URLSearchParams({
      mode: "payment",
      "line_items[0][price_data][currency]": "gbp",
      "line_items[0][price_data][unit_amount]": String(amount),
      "line_items[0][price_data][product_data][name]": "Braids by Zeina appointment deposit (test)",
      "line_items[0][price_data][product_data][description]": `Deposit for ${booking.service}`,
      "line_items[0][quantity]": "1",
      customer_email: booking.customer_email,
      "metadata[booking_id]": booking.id,
      "metadata[environment]": "test",
      success_url: `${origin}/admin?deposit=complete&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/admin?deposit=cancelled`,
    });
    try {
      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST", headers: { ...stripeHeaders(stripeSecret), "Content-Type": "application/x-www-form-urlencoded" }, body,
        signal: AbortSignal.timeout(15000),
      });
      const session = await response.json() as { id?: string; url?: string; error?: { message?: string } };
      if (!response.ok || !session.id || !session.url) return Response.json({ error: session.error?.message ?? "Could not create a Stripe test checkout." }, { status: 502 });
      const { error } = await admin.supabase.from("zeina_booking_requests").update({
        stripe_checkout_session_id: session.id, stripe_checkout_url: session.url, deposit_status: "unpaid",
      }).eq("id", booking.id);
      if (error) return Response.json({ error: "Stripe created the test link, but it could not be saved. Create a new link after applying the database update." }, { status: 503 });
      return Response.json({ ok: true, checkoutUrl: session.url, sessionId: session.id, depositStatus: "unpaid" });
    } catch {
      return Response.json({ error: "Stripe could not be reached. Please try again." }, { status: 502 });
    }
  }

  if (!booking.stripe_checkout_session_id) return Response.json({ error: "Create a test deposit link first." }, { status: 409 });
  try {
    const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(booking.stripe_checkout_session_id)}`, {
      headers: stripeHeaders(stripeSecret), signal: AbortSignal.timeout(15000),
    });
    const session = await response.json() as { id?: string; payment_status?: string; status?: string; metadata?: { booking_id?: string }; error?: { message?: string } };
    if (!response.ok || session.id !== booking.stripe_checkout_session_id || session.metadata?.booking_id !== booking.id) {
      return Response.json({ error: session.error?.message ?? "Could not verify this Stripe test checkout." }, { status: 502 });
    }
    const depositStatus = session.payment_status === "paid" ? "paid" : session.status === "expired" ? "expired" : "unpaid";
    const { error } = await admin.supabase.from("zeina_booking_requests").update({ deposit_status: depositStatus }).eq("id", booking.id);
    if (error) return Response.json({ error: "Payment status was checked but could not be saved." }, { status: 503 });
    return Response.json({ ok: true, depositStatus, checkoutUrl: null });
  } catch {
    return Response.json({ error: "Stripe could not be reached. Please try again." }, { status: 502 });
  }
}
