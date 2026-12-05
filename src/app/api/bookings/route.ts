import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";
import { createCustomerBookingToken } from "@/lib/customer-booking-token";
import { addDateDays, isOpenBookingTime, isValidDateKey, londonDateKey } from "@/lib/booking-slot";

export const dynamic = "force-dynamic";

type BookingInput = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  whatsapp?: unknown;
  service?: unknown;
  size?: unknown;
  addons?: unknown;
  price?: unknown;
  hairColour?: unknown;
  hairColourCustom?: unknown;
  locationType?: unknown;
  address?: unknown;
  date?: unknown;
  time?: unknown;
  notes?: unknown;
  notifyEmail?: unknown;
  notifySms?: unknown;
  website?: unknown;
  formStartedAt?: unknown;
};

const cleanText = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result && result.length <= max ? result : null;
};

function toE164(value: string | null) {
  if (!value) return null;
  const compact = value.replace(/[\s().-]/g, "");
  let normalized: string;
  if (compact.startsWith("+")) normalized = compact;
  else if (compact.startsWith("00")) normalized = `+${compact.slice(2)}`;
  else if (/^07[0-9]{9}$/.test(compact)) normalized = `+44${compact.slice(1)}`;
  else if (/^7[0-9]{9}$/.test(compact)) normalized = `+44${compact}`;
  else return null;
  return /^\+[1-9][0-9]{7,14}$/.test(normalized) ? normalized : null;
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return Response.json({ error: "Booking requests are not configured yet." }, { status: 503 });
  }

  let input: BookingInput;
  try {
    const body = await request.text();
    if (body.length > 32_000) return Response.json({ error: "Request is too large." }, { status: 413 });
    input = JSON.parse(body) as BookingInput;
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  // A hidden honeypot and minimum form completion time deter simple automated spam.
  if ((typeof input.website === "string" && input.website.trim()) ||
      typeof input.formStartedAt !== "number" || !Number.isFinite(input.formStartedAt) ||
      Date.now() - input.formStartedAt < 2500 || Date.now() - input.formStartedAt > 24 * 60 * 60 * 1000) {
    return Response.json({ error: "Please refresh the page and try your request again." }, { status: 400 });
  }
  const requestOrigin = request.headers.get("origin");
  if (requestOrigin) {
    try {
      if (new URL(requestOrigin).origin !== new URL(request.url).origin) return Response.json({ error: "This request could not be verified." }, { status: 403 });
    } catch { return Response.json({ error: "This request could not be verified." }, { status: 403 }); }
  }

  const name = cleanText(input.name, 120);
  const email = cleanText(input.email, 254);
  const service = cleanText(input.service, 120);
  const date = typeof input.date === "string" && isValidDateKey(input.date) ? input.date : null;
  const time = typeof input.time === "string" && /^\d{2}:\d{2}$/.test(input.time) ? input.time : null;
  const locationType = input.locationType === "home" || input.locationType === "studio" ? input.locationType : null;
  const addons = Array.isArray(input.addons) && input.addons.length <= 12 && input.addons.every((item) => typeof item === "string" && item.length <= 100)
    ? input.addons as string[] : null;
  const notifyEmail = input.notifyEmail !== false;
  const notifySms = input.notifySms === true;
  const price = input.price === null ? null : typeof input.price === "number" && Number.isFinite(input.price) && input.price >= 0 ? input.price : undefined;

  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !service || !date || !time || !locationType || !addons || price === undefined || (!notifyEmail && !notifySms)) {
    return Response.json({ error: "Please check the required booking details and try again." }, { status: 400 });
  }

  const address = cleanText(input.address, 500);
  if (locationType === "home" && !address) {
    return Response.json({ error: "A home service address is required." }, { status: 400 });
  }

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const phoneInput = cleanText(input.phone, 40);
  const customerPhone = toE164(phoneInput);
  if (notifySms && !customerPhone) {
    return Response.json({ error: "Enter a valid mobile number. UK numbers can start with 07; other countries should include + and the country code." }, { status: 400 });
  }

  const linkSecret = process.env.BOOKING_LINK_SECRET ?? process.env.CRON_SECRET;
  if (!linkSecret) return Response.json({ error: "Private booking links are not configured yet." }, { status: 503 });

  const clientIp = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const fingerprint = createHmac("sha256", linkSecret).update(clientIp).digest("hex");
  const { data: allowed, error: rateError } = await supabase.rpc("consume_zeina_booking_request_rate_limit", {
    p_fingerprint: fingerprint, p_max_requests: 5, p_window_seconds: 3600,
  });
  if (rateError) {
    console.error("Booking rate limit could not be checked:", rateError.message);
    return Response.json({ error: "Booking requests are temporarily unavailable. Please try again later." }, { status: 503 });
  }
  if (allowed !== true) return Response.json({ error: "Too many requests from this connection. Please try again in about an hour." }, { status: 429 });

  const todayLondon = londonDateKey();
  if (!date || !time || date < addDateDays(todayLondon, 7)) {
    return Response.json({ error: "Choose a valid appointment date at least seven days from today." }, { status: 400 });
  }
  const { data: schedule } = await supabase.from("zeina_site_settings").select("open_days").eq("id", "availability").maybeSingle();
  if (!isOpenBookingTime(date, time, schedule?.open_days ?? [0, 1, 2, 3, 4, 5, 6])) {
    return Response.json({ error: "Choose an available day and a time between 8:00 am and 7:00 pm." }, { status: 400 });
  }
  const { data: existing } = await supabase.from("zeina_booking_requests").select("id")
    .eq("preferred_date", date).eq("preferred_time", time).in("status", ["pending", "confirmed"]).limit(1);
  if (existing?.length) return Response.json({ error: "That time has just been requested. Please choose another appointment time." }, { status: 409 });

  const { data: savedBooking, error } = await supabase.from("zeina_booking_requests").insert({
    customer_name: name,
    customer_email: email,
    customer_phone: notifySms ? customerPhone : phoneInput,
    customer_whatsapp: cleanText(input.whatsapp, 40),
    service,
    size: cleanText(input.size, 80),
    addons,
    estimated_price: price,
    hair_colour: cleanText(input.hairColour, 80),
    hair_colour_custom: cleanText(input.hairColourCustom, 80),
    location_type: locationType,
    address,
    preferred_date: date,
    preferred_time: time,
    notes: cleanText(input.notes, 2000),
    notify_email: notifyEmail,
    notify_sms: notifySms,
    sms_consent_at: notifySms ? new Date().toISOString() : null,
    status: "pending",
  }).select("id").single();

  if (error) {
    console.error("Booking request could not be saved:", error.message);
    if (error.code === "23P01") return Response.json({ error: "That time has just been requested. Please choose another appointment time." }, { status: 409 });
    return Response.json({ error: "We couldn’t save your request just now. Please try again." }, { status: 503 });
  }
  const token = createCustomerBookingToken(savedBooking.id);
  if (!token) return Response.json({ error: "The private booking link could not be created." }, { status: 503 });
  const customerUrl = new URL("/customer-booking", request.url);
  customerUrl.searchParams.set("token", token);
  return Response.json({ ok: true, customerUrl: customerUrl.toString() }, { status: 201 });
}
