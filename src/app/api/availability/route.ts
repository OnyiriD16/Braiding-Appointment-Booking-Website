import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
const defaultDays = [0, 1, 2, 3, 4, 5, 6];

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return Response.json({ openDays: defaultDays, configured: false }, { headers: { "Cache-Control": "no-store" } });
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.from("zeina_site_settings")
    .select("open_days").eq("id", "availability").maybeSingle();
  if (error || !Array.isArray(data?.open_days)) {
    return Response.json({ openDays: defaultDays, configured: false }, { headers: { "Cache-Control": "no-store" } });
  }
  const openDays = data.open_days.filter((day: unknown) => Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6);
  return Response.json({ openDays, configured: true }, { headers: { "Cache-Control": "no-store" } });
}
