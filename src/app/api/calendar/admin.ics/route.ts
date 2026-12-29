import { createClient } from "@supabase/supabase-js";
import { isValidAdminCalendarToken } from "@/lib/admin-calendar-token";
import { createCalendarFile } from "@/lib/calendar-ics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!url || !serviceRoleKey) return new Response("Calendar feed is not configured.", { status: 503 });
  if (!isValidAdminCalendarToken(token, serviceRoleKey)) return new Response("Calendar link is invalid.", { status: 404 });

  const supabase = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.from("zeina_booking_requests")
    .select("id, customer_name, service, size, preferred_date, preferred_time, status, is_test, updated_at")
    .eq("is_test", false).eq("status", "confirmed").order("preferred_date", { ascending: true }).limit(1000);
  if (error) {
    console.error("Calendar feed could not load bookings:", error.message);
    return new Response("Calendar feed is temporarily unavailable.", { status: 503 });
  }

  const events = (data ?? []).map((booking) => ({
    id: booking.id,
    date: booking.preferred_date,
    time: booking.preferred_time,
    summary: `${booking.customer_name} — ${booking.service}${booking.size ? ` · ${booking.size}` : ""}`,
    description: "Confirmed appointment with Braids by Zeina. Duration is an estimated one-hour calendar block.",
    updatedAt: booking.updated_at,
  }));
  return new Response(createCalendarFile(events, "Braids by Zeina appointments"), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="braids-by-zeina.ics"',
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}
