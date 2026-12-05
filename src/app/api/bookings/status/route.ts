import { createClient } from "@supabase/supabase-js";
import { bookingStatusCopy, sendBookingMessage, type NotificationChannel } from "@/lib/booking-notifications";

const ADMIN_EMAIL = "daniel.onyiri@outlook.com";
const allowedStatuses = new Set(["pending", "confirmed", "declined", "cancelled"]);

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!url || !key) return Response.json({ error: "Booking updates are not configured." }, { status: 503 });
  if (!token) return Response.json({ error: "Sign in as the authorised admin to update a booking." }, { status: 401 });

  let input: { id?: unknown; status?: unknown };
  try { input = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (typeof input.id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.id) || typeof input.status !== "string" || !allowedStatuses.has(input.status)) {
    return Response.json({ error: "Choose a valid booking and status." }, { status: 400 });
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || authData.user?.email?.toLowerCase() !== ADMIN_EMAIL) {
    return Response.json({ error: "This admin account is not authorised to update bookings." }, { status: 403 });
  }
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(token);
  if (assuranceError) return Response.json({ error: "Could not verify your admin security level. Sign in again and enter your current authenticator code." }, { status: 403 });
  if (assurance?.currentLevel !== "aal2") return Response.json({ error: "Verify your authenticator code before updating bookings." }, { status: 403 });

  const { data: booking, error: readError } = await supabase.from("zeina_booking_requests")
    .select("*").eq("id", input.id).maybeSingle();
  if (readError || !booking) return Response.json({ error: "Booking was not found or cannot be accessed." }, { status: 404 });
  const status = input.status as "pending" | "confirmed" | "declined" | "cancelled";
  if (booking.status === status) return Response.json({ ok: true, status, notifications: [] });

  const updatedAt = new Date().toISOString();
  const { error: updateError } = await supabase.from("zeina_booking_requests")
    .update({ status, updated_at: updatedAt }).eq("id", booking.id);
  if (updateError?.code === "23P01") return Response.json({ error: "Another pending or confirmed request already uses that time. Resolve the conflicting request before confirming this one." }, { status: 409 });
  if (updateError) return Response.json({ error: "Could not update this booking. Please try again." }, { status: 503 });

  if (!(status === "confirmed" || status === "declined" || status === "cancelled")) {
    return Response.json({ ok: true, status, notifications: [] });
  }
  const { subject, message } = bookingStatusCopy(booking, status);
  const recipients: Array<{ channel: NotificationChannel; recipient: string }> = [];
  if (booking.notify_email && booking.customer_email) recipients.push({ channel: "email", recipient: booking.customer_email });
  if (booking.notify_sms && booking.customer_phone) recipients.push({ channel: "sms", recipient: booking.customer_phone });
  const eventKey = `status-${status}-${updatedAt}`;
  const notifications: Array<{ channel: NotificationChannel; deliveryStatus: string }> = [];

  for (const item of recipients) {
    const { data: log, error: logError } = await supabase.from("zeina_booking_notification_logs")
      .insert({
        booking_id: booking.id,
        event_key: eventKey,
        event_type: "status_update",
        appointment_status: status,
        channel: item.channel,
        recipient: item.recipient,
        delivery_status: "queued",
      })
      .select("id").single();
    if (logError || !log) {
      notifications.push({ channel: item.channel, deliveryStatus: "not logged" });
      continue;
    }

    const result = await sendBookingMessage(item.channel, item.recipient, subject, message);
    await supabase.from("zeina_booking_notification_logs").update({
      delivery_status: result.deliveryStatus,
      provider_reference: result.providerReference,
      error_message: result.errorMessage,
      sent_at: result.deliveryStatus === "sent" ? new Date().toISOString() : null,
    }).eq("id", log.id);
    notifications.push({ channel: item.channel, deliveryStatus: result.deliveryStatus });
  }

  return Response.json({ ok: true, status, notifications });
}
