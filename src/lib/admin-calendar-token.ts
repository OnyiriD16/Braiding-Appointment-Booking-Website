import { createHmac, timingSafeEqual } from "node:crypto";

export function createAdminCalendarToken(serviceRoleKey: string) {
  return createHmac("sha256", serviceRoleKey).update("braids-by-zeina-admin-calendar-v1").digest("hex");
}

export function isValidAdminCalendarToken(token: string, serviceRoleKey: string) {
  if (!/^[0-9a-f]{64}$/i.test(token)) return false;
  const expected = Buffer.from(createAdminCalendarToken(serviceRoleKey), "hex");
  const actual = Buffer.from(token, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
