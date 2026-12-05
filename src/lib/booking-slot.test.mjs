import test from "node:test";
import assert from "node:assert/strict";
import {
  addDateDays,
  has48HoursNotice,
  isOpenBookingTime,
  isValidDateKey,
  londonDateKey,
  londonWallTimeAsDate,
} from "./booking-slot.ts";

test("London date keys follow the business timezone near midnight", () => {
  assert.equal(londonDateKey(new Date("2026-07-05T23:30:00.000Z")), "2026-07-06");
  assert.equal(londonDateKey(new Date("2026-12-05T23:30:00.000Z")), "2026-12-05");
});

test("calendar-day arithmetic handles month ends, leap days, and year ends", () => {
  assert.equal(addDateDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDateDays("2024-02-29", 1), "2024-03-01");
  assert.equal(addDateDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDateDays("2026-01-01", -1), "2025-12-31");
});

test("date validation rejects malformed and impossible calendar dates", () => {
  assert.equal(isValidDateKey("2026-06-15"), true);
  assert.equal(isValidDateKey("2025-02-29"), false);
  assert.equal(isValidDateKey("2026-13-01"), false);
  assert.equal(isValidDateKey("15-06-2026"), false);
  assert.equal(isValidDateKey(""), false);
  assert.equal(isValidDateKey(null), false);
  assert.equal(isValidDateKey(20260615), false);
});

test("booking hours include both endpoints but only on an open weekday", () => {
  const mondayOnly = [1];
  assert.equal(isOpenBookingTime("2026-06-15", "08:00", mondayOnly), true);
  assert.equal(isOpenBookingTime("2026-06-15", "19:00", mondayOnly), true);
  assert.equal(isOpenBookingTime("2026-06-15", "07:00", mondayOnly), false);
  assert.equal(isOpenBookingTime("2026-06-15", "19:01", mondayOnly), false);
  assert.equal(isOpenBookingTime("2026-06-15", "08:30", mondayOnly), false);
  assert.equal(isOpenBookingTime("2026-06-14", "10:00", mondayOnly), false);
});

test("booking-time validation rejects malformed values and invalid availability", () => {
  assert.equal(isOpenBookingTime("not-a-date", "10:00", [0, 1, 2, 3, 4, 5, 6]), false);
  assert.equal(isOpenBookingTime("2026-06-15", "8:00", [1]), false);
  assert.equal(isOpenBookingTime("2026-06-15", "08:00", null), false);
  assert.equal(isOpenBookingTime("2026-06-15", "08:00", []), false);
});

test("London wall time conversion uses winter and summer offsets", () => {
  assert.equal(londonWallTimeAsDate("2026-01-10", "12:00").toISOString(), "2026-01-10T12:00:00.000Z");
  assert.equal(londonWallTimeAsDate("2026-07-10", "12:00").toISOString(), "2026-07-10T11:00:00.000Z");
});

test("the 48-hour rule accepts the exact boundary and rejects anything sooner", () => {
  const appointment = londonWallTimeAsDate("2026-01-10", "12:00");
  assert.equal(has48HoursNotice("2026-01-10", "12:00", new Date(appointment.getTime() - 48 * 60 * 60 * 1000)), true);
  assert.equal(has48HoursNotice("2026-01-10", "12:00", new Date(appointment.getTime() - 48 * 60 * 60 * 1000 + 1)), false);
});
