const BOOKING_TIME_ZONE = "Europe/London";

/** Returns today's calendar date in the business time zone, independent of server location. */
export function londonDateKey(now = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: BOOKING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now).map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/** Adds calendar days without letting the machine's local time zone affect date-only values. */
export function addDateDays(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Rejects impossible dates as well as strings that do not use YYYY-MM-DD. */
export function isValidDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

/** Checks the public booking window against the selected weekly availability. */
export function isOpenBookingTime(date: string, time: string, openDays: unknown) {
  if (!isValidDateKey(date) || !/^\d{2}:\d{2}$/.test(time)) return false;
  const [hour, minute] = time.split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute !== 0 || hour < 8 || hour > 19) return false;
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return Array.isArray(openDays) && openDays.some((day) => Number(day) === weekday);
}

/**
 * Converts a London wall-clock appointment into an instant.
 * Iterative offset correction accounts for GMT/BST without assuming a fixed UTC offset.
 */
export function londonWallTimeAsDate(dateKey: string, time: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let index = 0; index < 3; index += 1) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
      timeZone: BOOKING_TIME_ZONE,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(guess)).map((part) => [part.type, part.value]));
    const observed = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    guess += target - observed;
  }
  return new Date(guess);
}

/** Returns whether the appointment still meets the 48-hour customer change window. */
export function has48HoursNotice(dateKey: string, time: string, now = new Date()) {
  return londonWallTimeAsDate(dateKey, time).getTime() - now.getTime() >= 48 * 60 * 60 * 1000;
}
