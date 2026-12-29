import { createClient } from "@supabase/supabase-js";
import { createAdminCalendarToken } from "@/lib/admin-calendar-token";

export const dynamic = "force-dynamic";
const ADMIN_EMAIL = "daniel.onyiri@outlook.com";

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!url || !key || !serviceRoleKey) return Response.json({ error: "Calendar linking is not configured." }, { status: 503 });
  if (!token) return Response.json({ error: "Sign in as the authorised admin to create this link." }, { status: 401 });

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || authData.user?.email?.toLowerCase() !== ADMIN_EMAIL) {
    return Response.json({ error: "This admin account is not authorised to create a calendar link." }, { status: 403 });
  }
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(token);
  if (assuranceError || assurance?.currentLevel !== "aal2") {
    return Response.json({ error: "Verify your authenticator code before creating a calendar link." }, { status: 403 });
  }

  const feedUrl = new URL("/api/calendar/admin.ics", request.url);
  feedUrl.searchParams.set("token", createAdminCalendarToken(serviceRoleKey));
  return Response.json({ ok: true, calendarUrl: feedUrl.toString() }, { headers: { "Cache-Control": "no-store" } });
}
