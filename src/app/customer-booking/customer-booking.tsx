"use client";

import { useCallback, useEffect, useState } from "react";

type BookingSummary = {
  service: string;
  date: string;
  time: string;
  estimatedPrice: number | null;
  status: "pending" | "confirmed" | "declined" | "cancelled";
  depositStatus: "not_requested" | "unpaid" | "paid" | "expired";
  rescheduleCount: number;
};

const statusCopy: Record<BookingSummary["status"], string> = {
  pending: "Waiting for confirmation",
  confirmed: "Confirmed",
  declined: "Unable to accept this request",
  cancelled: "Cancelled",
};

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function monthEnd(value: string) {
  const [year, month] = value.split("-").map(Number);
  return `${value.slice(0, 7)}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;
}

export default function CustomerBooking({ token, paymentReturn }: { token: string; paymentReturn: string }) {
  const [booking, setBooking] = useState<BookingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newTime, setNewTime] = useState("");

  const refresh = useCallback(async (showFeedback = false) => {
    if (!token) {
      setMessage("This private booking link is missing or incomplete.");
      setLoading(false);
      return;
    }
    if (showFeedback) setBusy(true);
    try {
      if (paymentReturn === "success") {
        await fetch("/api/customer-booking", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, action: "refresh" }),
        });
      }
      const response = await fetch(`/api/customer-booking?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not load this booking.");
      setBooking(result.booking as BookingSummary);
      if (paymentReturn === "success") setMessage("Sandbox checkout returned. Refresh the status below to confirm the test payment.");
      else if (paymentReturn === "cancelled") setMessage("Checkout was cancelled. No payment was taken.");
      else if (showFeedback) setMessage("Booking status refreshed.");
      else setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load this booking.");
    } finally {
      setLoading(false);
      setBusy(false);
    }
  }, [token, paymentReturn]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function startCheckout() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/customer-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "checkout" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not start checkout.");
      if (result.paid) {
        await refresh(true);
      } else if (typeof result.checkoutUrl === "string") {
        window.location.assign(result.checkoutUrl);
      } else {
        throw new Error("Checkout is unavailable right now. Refresh this page and try again.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start checkout.");
      setBusy(false);
    }
  }

  async function changeBooking(action: "cancel" | "reschedule") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/customer-booking", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action, date: newDate, time: newTime }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not update this booking.");
      setMessage(action === "cancel" ? "Your request has been cancelled." : "Your new time has been sent for confirmation.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update this booking.");
    } finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-[#effbfa] px-4 py-10 text-[#17383b] sm:px-8">
    <div className="mx-auto max-w-xl">
      <header className="border-b border-[#d4e9e7] pb-5">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#1499a2]">Braids by Zeina</p>
        <h1 className="mt-2 font-serif text-3xl">Your booking</h1>
      </header>
      <section className="mt-7 rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
        {loading ? <p className="text-sm text-[#587276]">Loading your booking…</p> : !booking ? <>
          <h2 className="font-serif text-2xl">Booking link unavailable</h2>
          <p className="mt-2 text-sm leading-6 text-[#587276]">This private link may be incomplete or expired. Use the link from your original request confirmation.</p>
        </> : <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-2xl">{statusCopy[booking.status]}</h2>
            <span className="rounded-full bg-[#e5f7f5] px-3 py-1.5 text-xs font-semibold capitalize text-[#155e62]">{booking.status}</span>
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-[#748b8d]">Style</dt><dd className="text-right font-medium">{booking.service}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-[#748b8d]">Requested time</dt><dd className="text-right font-medium">{formatDate(booking.date)} · {booking.time.slice(0, 5)}</dd></div>
            {booking.estimatedPrice !== null && <div className="flex justify-between gap-4"><dt className="text-[#748b8d]">Estimated service price</dt><dd className="font-medium">£{booking.estimatedPrice}</dd></div>}
          </dl>
          {booking.status === "pending" && <p className="mt-5 rounded-xl bg-[#f5faf9] p-4 text-sm leading-6 text-[#587276]">Your request is waiting for review. The deposit option will appear here after the appointment is confirmed.</p>}
          {(booking.status === "pending" || booking.status === "confirmed") && <div className="mt-5 rounded-xl border border-[#c6dfdc] bg-white p-4">
            <h3 className="font-semibold">Change this request</h3>
            <p className="mt-1 text-sm leading-5 text-[#587276]">{booking.rescheduleCount >= 2 ? "You’ve used both online reschedules for this booking. Contact Zeina directly if you need another change." : "You can reschedule up to twice, within the same month and at least seven days ahead. A changed time returns to pending for review."}</p>
            {booking.rescheduleCount < 2 && <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">New date<input type="date" value={newDate} min={`${booking.date.slice(0, 7)}-01`} max={monthEnd(booking.date)} onChange={(event) => setNewDate(event.target.value)} className="mt-1 w-full rounded-lg border border-[#c6dfdc] px-3 py-2" /></label>
              <label className="text-sm">New time<select value={newTime} onChange={(event) => setNewTime(event.target.value)} className="mt-1 w-full rounded-lg border border-[#c6dfdc] px-3 py-2"><option value="">Choose a time</option>{Array.from({ length: 12 }, (_, index) => `${String(index + 8).padStart(2, "0")}:00`).map((time) => <option key={time} value={time}>{time}</option>)}</select></label>
              <button type="button" disabled={busy || !newDate || !newTime} onClick={() => void changeBooking("reschedule")} className="rounded-lg bg-[#1499a2] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2">{busy ? "Updating…" : "Request this new time"}</button>
            </div>}
            <p className="mt-3 text-xs text-[#748b8d]">Confirmed appointments can be changed online up to 48 hours before the appointment. Closer changes need direct contact.</p>
            <button type="button" disabled={busy} onClick={() => { if (window.confirm("Cancel this appointment request?")) void changeBooking("cancel"); }} className="mt-3 rounded-lg border border-[#dfb7ad] px-4 py-2 text-sm font-semibold text-[#8e4434] disabled:opacity-50">Cancel request</button>
          </div>}
          {booking.status === "confirmed" && <div className="mt-5 rounded-xl border border-[#c6dfdc] bg-[#f5faf9] p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-[#155e62]">Calendar</p>
            <p className="mt-2 text-sm leading-6 text-[#587276]">Add this confirmed appointment to Google Calendar, Apple Calendar, Outlook, or another calendar app.</p>
            <a href={`/api/customer-booking/calendar?token=${encodeURIComponent(token)}`} download="braids-by-zeina-appointment.ics" className="mt-3 inline-block rounded-lg border border-[#c6dfdc] bg-white px-4 py-2.5 text-sm font-semibold text-[#147e86]">Add to calendar</a>
            <p className="mt-2 text-xs leading-5 text-[#748b8d]">The event uses an estimated one-hour block until service durations are confirmed.</p>
          </div>}
          {booking.status === "confirmed" && <div className="mt-5 rounded-xl border border-[#c6dfdc] bg-[#f5faf9] p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-[#155e62]">Deposit · Stripe Sandbox</p>
            <p className="mt-2 text-sm leading-6 text-[#587276]">This checkout is for testing only. It cannot charge real money.</p>
            <p className="mt-3 text-sm font-semibold capitalize">Status: {booking.depositStatus.replaceAll("_", " ")}</p>
            {booking.depositStatus === "paid" ? <p className="mt-3 text-sm font-semibold text-[#376548]">Sandbox payment received.</p> : <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void startCheckout()} disabled={busy} className="rounded-lg bg-[#1499a2] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Opening checkout…" : "Pay £10 deposit (Sandbox)"}</button>
              {booking.depositStatus === "unpaid" && <button type="button" onClick={() => void refresh(true)} disabled={busy} className="rounded-lg border border-[#c6dfdc] px-4 py-2.5 text-sm disabled:opacity-50">Refresh payment status</button>}
            </div>}
          </div>}
          {booking.status === "declined" && <p className="mt-5 rounded-xl bg-[#f5faf9] p-4 text-sm leading-6 text-[#587276]">This request wasn’t confirmed. No deposit is due.</p>}
          {booking.status === "cancelled" && <p className="mt-5 rounded-xl bg-[#f5faf9] p-4 text-sm leading-6 text-[#587276]">This request is cancelled. No further payment is due here.</p>}
          <button type="button" onClick={() => void refresh(true)} disabled={busy} className="mt-5 text-sm font-semibold text-[#147e86] underline underline-offset-2 disabled:opacity-50">Refresh booking status</button>
        </>}
        {message && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{message}</p>}
      </section>
      <p className="mt-5 text-xs leading-5 text-[#748b8d]">Keep this private link to check your booking. It only shows this request and does not reveal other bookings.</p>
      <a href="/zeina-braids-design.html" className="mt-4 inline-block text-sm font-semibold text-[#147e86] underline underline-offset-2">Back to the website</a>
    </div>
  </main>;
}
