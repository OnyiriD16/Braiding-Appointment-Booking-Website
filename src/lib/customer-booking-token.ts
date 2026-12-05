import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;

function getSecret() {
  return process.env.BOOKING_LINK_SECRET ?? process.env.CRON_SECRET;
}

export function createCustomerBookingToken(bookingId: string) {
  const secret = getSecret();
  if (!secret) return null;
  const payload = Buffer.from(JSON.stringify({ bookingId, expiresAt: Date.now() + TOKEN_LIFETIME_MS })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function readCustomerBookingToken(token: string) {
  const secret = getSecret();
  const [payload, signature, extra] = token.split(".");
  if (!secret || !payload || !signature || extra) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let received: Buffer;
  try {
    received = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { bookingId?: unknown; expiresAt?: unknown };
    if (typeof decoded.bookingId !== "string" || !/^[0-9a-f-]{36}$/i.test(decoded.bookingId)) return null;
    if (typeof decoded.expiresAt !== "number" || decoded.expiresAt <= Date.now()) return null;
    return decoded.bookingId;
  } catch {
    return null;
  }
}
