import { createClient } from "@supabase/supabase-js";
import { readCustomerBookingToken } from "@/lib/customer-booking-token";
import { createCalendarFile } from "@/lib/calendar-ics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const bookingId = readCustomerBookingToken(token);
  if (!url || !serviceRoleKey || !bookingId) return new Response("This private booking link is invalid or has expired.", { status: 404 });

  const supabase = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: booking, error } = await supabase.from("zeina_booking_requests")
    .select("id, service, size, preferred_date, preferred_time, status, updated_at")
    .eq("id", bookingId).maybeSingle();
  if (error || !booking) return new Response("This booking was not found.", { status: 404 });
  if (booking.status !== "confirmed") return new Response("Add to calendar is available after confirmation.", { status: 409 });

  const calendar = createCalendarFile([{
    id: booking.id,
    date: booking.preferred_date,
    time: booking.preferred_time,
    summary: `Braids by Zeina — ${booking.service}${booking.size ? ` · ${booking.size}` : ""}`,
    description: "Confirmed appointment with Braids by Zeina. Duration is an estimated one-hour calendar block.",
    updatedAt: booking.updated_at,
  }], "Braids by Zeina appointment");
  return new Response(calendar, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="braids-by-zeina-appointment.ics"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}
