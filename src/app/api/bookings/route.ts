import { createClient } from "@supabase/supabase-js";
import { createCustomerBookingToken } from "@/lib/customer-booking-token";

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
};

const cleanText = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result && result.length <= max ? result : null;
};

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

  const name = cleanText(input.name, 120);
  const email = cleanText(input.email, 254);
  const service = cleanText(input.service, 120);
  const date = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : null;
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
  const customerPhone = cleanText(input.phone, 40);
  if (notifySms && !customerPhone) {
    return Response.json({ error: "Enter a phone number before opting into text updates." }, { status: 400 });
  }

  const linkSecret = process.env.BOOKING_LINK_SECRET ?? process.env.CRON_SECRET;
  if (!linkSecret) return Response.json({ error: "Private booking links are not configured yet." }, { status: 503 });

  const { data: savedBooking, error } = await supabase.from("zeina_booking_requests").insert({
    customer_name: name,
    customer_email: email,
    customer_phone: customerPhone,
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
    return Response.json({ error: "We couldn’t save your request just now. Please try again." }, { status: 503 });
  }
  const token = createCustomerBookingToken(savedBooking.id);
  if (!token) return Response.json({ error: "The private booking link could not be created." }, { status: 503 });
  const customerUrl = new URL("/customer-booking", request.url);
  customerUrl.searchParams.set("token", token);
  return Response.json({ ok: true, customerUrl: customerUrl.toString() }, { status: 201 });
}
