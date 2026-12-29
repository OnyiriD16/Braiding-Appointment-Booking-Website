"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient, Session, SupabaseClient } from "@supabase/supabase-js";

const ADMIN_EMAIL = "daniel.onyiri@outlook.com";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DEFAULT_DAYS = [0, 1, 2, 3, 4, 5, 6];
const BOOKING_STATUSES = ["pending", "confirmed", "declined", "cancelled"] as const;

type BookingStatus = (typeof BOOKING_STATUSES)[number];
type BookingRequest = {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  customer_whatsapp: string | null;
  service: string;
  size: string | null;
  addons: string[];
  estimated_price: number | null;
  hair_colour: string | null;
  hair_colour_custom: string | null;
  location_type: "studio" | "home";
  address: string | null;
  preferred_date: string;
  preferred_time: string;
  notes: string | null;
  status: BookingStatus;
  is_test: boolean;
  deposit_status?: "not_requested" | "unpaid" | "paid" | "expired";
  stripe_checkout_session_id?: string | null;
  stripe_checkout_url?: string | null;
  created_at: string;
};
type MfaEnrollment = { id: string; qrCode: string; secret: string };
type NotificationLog = {
  id: string;
  booking_id: string;
  event_type: "status_update" | "appointment_reminder";
  appointment_status: BookingStatus | null;
  channel: "email" | "sms";
  recipient: string;
  delivery_status: "queued" | "sent" | "failed" | "skipped";
  error_message: string | null;
  created_at: string;
};

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function makeCalendarCells(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const cellCount = Math.ceil((offset + new Date(year, month, 0).getDate()) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(year, month - 1, index - offset + 1);
    return date.getMonth() === month - 1 ? dateKey(date) : "";
  });
}

function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? createClient(url, key) : null;
}

export default function AdminPage() {
  const supabase = useMemo(() => getSupabase(), []);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordStepDone, setPasswordStepDone] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [sessionEmail, setSessionEmail] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaMessage, setMfaMessage] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaEnrollment, setMfaEnrollment] = useState<MfaEnrollment | null>(null);
  const [days, setDays] = useState<number[]>(DEFAULT_DAYS);
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [appointmentView, setAppointmentView] = useState<"list" | "calendar">("list");
  const [showTestBookings, setShowTestBookings] = useState(false);
  const [calendarMonthKey, setCalendarMonthKey] = useState("");
  const [calendarSelectedDate, setCalendarSelectedDate] = useState("");
  const calendarInitialized = useRef(false);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsMessage, setBookingsMessage] = useState("");
  const [updatingBooking, setUpdatingBooking] = useState("");
  const [updatingDeposit, setUpdatingDeposit] = useState("");
  const [loading, setLoading] = useState(() => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY));
  const [saving, setSaving] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [message, setMessage] = useState("");
  const [calendarFeedUrl, setCalendarFeedUrl] = useState("");
  const [calendarFeedBusy, setCalendarFeedBusy] = useState(false);
  const [calendarFeedMessage, setCalendarFeedMessage] = useState("");

  const loadSchedule = useCallback(async () => {
    if (!supabase) {
      setMessage("Supabase settings are missing. Add the project URL and publishable key to the local environment.");
      return;
    }
    const { data, error } = await supabase.from("zeina_site_settings")
      .select("open_days").eq("id", "availability").maybeSingle();
    if (error) {
      setMessage("The schedule database is not ready yet. Run the setup file linked below in the Supabase SQL Editor.");
      return;
    }
    if (Array.isArray(data?.open_days)) setDays(data.open_days);
    setMessage("");
  }, [supabase]);

  const loadBookings = useCallback(async () => {
    if (!supabase) return;
    setBookingsLoading(true);
    const [bookingResult, logResult] = await Promise.all([
      supabase.from("zeina_booking_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("zeina_booking_notification_logs").select("*").order("created_at", { ascending: false }).limit(200),
    ]);
    if (bookingResult.error) {
      setBookingsMessage("Booking requests are not available yet. Apply the booking requests database setup in Supabase.");
    } else {
      setBookings(bookingResult.data as BookingRequest[]);
      setBookingsMessage(logResult.error ? "Bookings loaded. Apply the notifications database setup to enable delivery history." : "");
    }
    if (!logResult.error) setNotificationLogs(logResult.data as NotificationLog[]);
    setBookingsLoading(false);
  }, [supabase]);

  const resumeSession = useCallback(async (session: Session | null) => {
    if (!supabase || !session) {
      setSessionEmail("");
      setMfaRequired(false);
      setMfaFactorId("");
      setLoading(false);
      return;
    }
    const userEmail = session.user.email ?? "";
    if (userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      await supabase.auth.signOut();
      setSessionEmail("");
      setMessage("That account is not authorised for this admin page.");
      setLoading(false);
      return;
    }
    setSessionEmail(userEmail);
    if (!calendarInitialized.current) {
      const todayKey = dateKey(new Date());
      setCalendarMonthKey(todayKey.slice(0, 7));
      setCalendarSelectedDate(todayKey);
      calendarInitialized.current = true;
    }
    const [factorResult, assuranceResult] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    const { data: factors } = factorResult;
    const { data: assurance } = assuranceResult;
    if (factorResult.error || assuranceResult.error) {
      setMfaRequired(true);
      setMfaMessage("Could not verify your MFA status. Sign out and try again before opening appointment data.");
      setLoading(false);
      return;
    }
    const verifiedFactor = factors?.totp.find((factor) => factor.status === "verified");
    setMfaFactorId(verifiedFactor?.id ?? "");
    const needsChallenge = Boolean(verifiedFactor && assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2");
    setMfaRequired(needsChallenge);
    if (!needsChallenge && verifiedFactor) {
      await Promise.all([loadSchedule(), loadBookings()]);
    }
    setLoading(false);
  }, [supabase, loadSchedule, loadBookings]);

  useEffect(() => {
    let alive = true;
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) void resumeSession(data.session);
    }).catch(() => {
      if (alive) {
        setMessage("Could not check your admin session. Refresh the page and try again.");
        setLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!alive || event === "INITIAL_SESSION") return;
      setLoading(true);
      window.setTimeout(() => { if (alive) void resumeSession(session); }, 0);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [supabase, resumeSession]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!supabase) {
      setMessage("Supabase is not configured for this project.");
      return;
    }
    if (email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      setMessage("Use the authorised admin email for this page.");
      return;
    }
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMessage("Sign-in failed. Check the email and password, or use a secure sign-in link to create or reset your password.");
    } catch {
      setMessage("Could not sign in. Check your connection and try again.");
    } finally {
      setPassword("");
    }
  }

  async function sendSignInLink() {
    setMessage("");
    if (!supabase) { setMessage("Supabase is not configured for this project."); return; }
    if (email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      setMessage("Use the authorised admin email for this page.");
      return;
    }
    setSendingLink(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: ADMIN_EMAIL,
        options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + "/admin" },
      });
      setMessage(error
        ? `Could not send the sign-in link: ${error.message}`
        : "Sign-in link sent. Open it in this browser, then create your admin password below. This is a secure sign-in link; the site does not add a request limit.");
    } catch {
      setMessage("Could not send the sign-in link. Check your connection and Supabase email delivery settings, then try again.");
    } finally {
      setSendingLink(false);
    }
  }

  async function saveAdminPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage("");
    if (!supabase || !sessionEmail) return;
    if (newPassword.length < 12) {
      setPasswordMessage("Use at least 12 characters for your password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage("The passwords do not match.");
      return;
    }
    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordMessage(`Could not save the password: ${error.message}`);
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStepDone(true);
      setPasswordMessage("Admin password saved. You can use it the next time you sign in.");
    } catch {
      setPasswordMessage("Could not save the password. Check your connection and try again.");
    } finally {
      setPasswordSaving(false);
    }
  }

  async function beginMfaEnrollment() {
    if (!supabase || !sessionEmail) return;
    setMfaBusy(true);
    setMfaMessage("");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Braids by Zeina admin authenticator",
        issuer: "Braids by Zeina",
      });
      if (error) {
        setMfaMessage(`Could not start authenticator setup: ${error.message}`);
      } else {
        setMfaEnrollment({ id: data.id, qrCode: `data:image/svg+xml;utf-8,${encodeURIComponent(data.totp.qr_code)}`, secret: data.totp.secret });
      }
    } catch {
      setMfaMessage("Could not start authenticator setup. Check your connection and try again.");
    } finally {
      setMfaBusy(false);
    }
  }

  async function verifyMfaEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !mfaEnrollment) return;
    setMfaBusy(true);
    setMfaMessage("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfaEnrollment.id, code: mfaCode.trim() });
      if (error) {
        setMfaMessage("That code was not accepted. Check your authenticator app and try the current code.");
        return;
      }
      setMfaFactorId(mfaEnrollment.id);
      setMfaEnrollment(null);
      setMfaCode("");
      setMfaRequired(false);
      setMfaMessage("Authenticator app verified. A fresh code will be required at the next sign-in.");
      await Promise.all([loadSchedule(), loadBookings()]);
    } catch {
      setMfaMessage("Could not verify the authenticator code. Check your connection and try again.");
    } finally {
      setMfaBusy(false);
    }
  }

  async function verifyMfaChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !mfaFactorId) return;
    setMfaBusy(true);
    setMfaMessage("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfaFactorId, code: mfaCode.trim() });
      if (error) {
        setMfaMessage("That code was not accepted. Check your authenticator app and try the current code.");
        return;
      }
      setMfaRequired(false);
      setMfaCode("");
      await Promise.all([loadSchedule(), loadBookings()]);
    } catch {
      setMfaMessage("Could not verify the authenticator code. Check your connection and try again.");
    } finally {
      setMfaBusy(false);
    }
  }

  function moveCalendarMonth(amount: number) {
    if (!calendarMonthKey) return;
    const [year, month] = calendarMonthKey.split("-").map(Number);
    const next = new Date(year, month - 1 + amount, 1);
    const nextKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
    setCalendarMonthKey(nextKey);
    setCalendarSelectedDate(`${nextKey}-01`);
  }

  function toggleDay(day: number) {
    setDays((current) => {
      if (current.includes(day)) {
        if (current.length === 1) {
          setMessage("Keep at least one day open for booking requests.");
          return current;
        }
        return current.filter((value) => value !== day);
      }
      return [...current, day].sort((a, b) => a - b);
    });
  }

  async function saveSchedule() {
    if (!supabase || !sessionEmail) return;
    setSaving(true);
    setMessage("");
    const { error } = await supabase.from("zeina_site_settings")
      .update({ open_days: days, updated_at: new Date().toISOString() })
      .eq("id", "availability");
    if (error) {
      setMessage("Could not save. Run the database setup file and check that the admin account is authorised.");
    } else {
      setMessage("Availability saved. The public booking form will use these days.");
    }
    setSaving(false);
  }

  async function createCalendarFeedLink() {
    if (!supabase) return;
    setCalendarFeedBusy(true);
    setCalendarFeedMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.access_token) throw new Error("Sign in again to create the calendar link.");
      const response = await fetch("/api/calendar/admin-link", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.calendarUrl !== "string") throw new Error(result.error || "Could not create the calendar link.");
      setCalendarFeedUrl(result.calendarUrl);
      try {
        await navigator.clipboard.writeText(result.calendarUrl);
        setCalendarFeedMessage("Private calendar link copied. Add it to Google Calendar, Apple Calendar, or Outlook as a subscription.");
      } catch {
        setCalendarFeedMessage("Private calendar link ready. Copy it into Google Calendar, Apple Calendar, or Outlook as a subscription.");
      }
    } catch (error) {
      setCalendarFeedMessage(error instanceof Error ? error.message : "Could not create the calendar link.");
    } finally {
      setCalendarFeedBusy(false);
    }
  }

  async function updateBookingStatus(id: string, status: BookingStatus) {
    if (!supabase || !sessionEmail) return;
    setUpdatingBooking(id);
    setBookingsMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.access_token) throw new Error("Sign in again to update this booking.");
      const response = await fetch("/api/bookings/status", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ id, status }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not update this request.");
      setBookings((current) => current.map((booking) => booking.id === id ? { ...booking, status } : booking));
      const failed = Array.isArray(result.notifications) && result.notifications.some((item: { deliveryStatus?: string }) => item.deliveryStatus !== "sent");
      setBookingsMessage(failed ? "Status saved. One or more notifications could not be sent; review the delivery history below." : "Status saved and selected customer notifications were sent.");
      await loadBookings();
    } catch (error) {
      setBookingsMessage(error instanceof Error ? error.message : "Could not update this request. Please try again.");
    } finally {
      setUpdatingBooking("");
    }
  }

  async function toggleTestBooking(booking: BookingRequest) {
    if (!supabase || !sessionEmail) return;
    const { error } = await supabase.from("zeina_booking_requests").update({ is_test: !booking.is_test }).eq("id", booking.id);
    if (error) setBookingsMessage("Could not change the test label. Apply the latest booking reliability migration in Supabase first.");
    else {
      setBookings((current) => current.map((item) => item.id === booking.id ? { ...item, is_test: !booking.is_test } : item));
      setBookingsMessage(booking.is_test ? "Request moved back into the regular appointment list." : "Request marked as a test and separated from regular appointments.");
    }
  }

  async function manageTestDeposit(bookingId: string) {
    if (!supabase || !sessionEmail) return;
    setUpdatingDeposit(bookingId);
    setBookingsMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.access_token) throw new Error("Sign in again to manage this deposit.");
      const response = await fetch("/api/bookings/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ bookingId, action: "refresh" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not manage the test deposit.");
      setBookings((current) => current.map((booking) => booking.id === bookingId ? {
        ...booking,
        deposit_status: result.depositStatus,
        stripe_checkout_url: result.checkoutUrl || booking.stripe_checkout_url,
        stripe_checkout_session_id: result.sessionId || booking.stripe_checkout_session_id,
      } : booking));
      setBookingsMessage(`Stripe Sandbox payment status: ${result.depositStatus}.`);
    } catch (error) {
      setBookingsMessage(error instanceof Error ? error.message : "Could not manage the test deposit.");
    } finally {
      setUpdatingDeposit("");
    }
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setSessionEmail("");
    setPassword("");
    setMessage("You have signed out.");
  }

  const calendarCells = calendarMonthKey ? makeCalendarCells(calendarMonthKey) : [];
  const filteredBookings = bookings.filter((booking) => showTestBookings || !booking.is_test);
  const bookingsForSelectedDate = filteredBookings.filter((booking) => booking.preferred_date === calendarSelectedDate);
  const visibleBookings = appointmentView === "calendar" ? bookingsForSelectedDate : filteredBookings;

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#effbfa] text-[#17383b]">Loading private admin…</main>;

  return (
    <main className="min-h-screen bg-[#effbfa] px-4 py-8 text-[#17383b] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#d4e9e7] pb-5">
          <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-[#1499a2]">Braids by Zeina</p><h1 className="mt-1 font-serif text-3xl">Private admin</h1></div>
          {sessionEmail ? <div className="flex items-center gap-3"><span className="hidden text-xs text-[#587276] sm:inline">{sessionEmail}</span><button onClick={signOut} className="rounded-lg border border-[#c6dfdc] px-4 py-2 text-sm">Sign out</button></div> : <a href="/zeina-braids-design.html" className="rounded-lg border border-[#c6dfdc] px-4 py-2 text-sm">View customer site</a>}
        </header>

        {!sessionEmail ? (
          <section className="mx-auto mt-12 max-w-md rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Admin sign-in</p>
            <h2 className="mt-2 font-serif text-2xl">Welcome back</h2>
            <p className="mt-2 text-sm leading-6 text-[#587276]">This page is separate from the customer website. Only the authorised admin account can save schedule changes.</p>
            <form onSubmit={signIn} className="mt-6 space-y-4">
              <label className="block text-sm font-medium">Email
                <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
              </label>
              <label className="block text-sm font-medium">Password
                <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
              </label>
              <button type="submit" className="w-full rounded-lg bg-[#1499a2] px-4 py-3 font-semibold text-white hover:bg-[#0e747a]">Sign in</button>
            </form>
            <button type="button" onClick={sendSignInLink} disabled={sendingLink} className="mt-3 w-full rounded-lg border border-[#84c6c5] px-4 py-3 font-semibold text-[#155e62] hover:bg-[#effbfa] disabled:opacity-50">{sendingLink ? "Sending link…" : "Email me a secure sign-in link"}</button>
            {message && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{message}</p>}
            <p className="mt-5 text-xs leading-5 text-[#748b8d]">For first-time setup, open the secure link in this browser. After signing in, create an admin password below. The website does not add a limit to link requests; Supabase and the email provider may apply their own delivery safeguards.</p>
          </section>
        ) : mfaRequired ? (
          <section className="mx-auto mt-12 max-w-md rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Extra sign-in check</p>
            <h2 className="mt-2 font-serif text-2xl">Verify your authenticator code</h2>
            <p className="mt-2 text-sm leading-6 text-[#587276]">Enter the current code from the authenticator app linked to this admin account.</p>
            {mfaFactorId ? <form onSubmit={verifyMfaChallenge} className="mt-5 space-y-4">
              <label className="block text-sm font-medium">6-digit code
                <input inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 tracking-[.3em] outline-none focus:border-[#1499a2]" />
              </label>
              <button type="submit" disabled={mfaBusy || mfaCode.length !== 6} className="w-full rounded-lg bg-[#1499a2] px-4 py-3 font-semibold text-white disabled:opacity-50">{mfaBusy ? "Verifying…" : "Verify and continue"}</button>
            </form> : <p className="mt-4 text-sm text-[#765e2c]">MFA status could not be checked. Sign out and try again before continuing.</p>}
            {mfaMessage && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{mfaMessage}</p>}
            <button type="button" onClick={signOut} className="mt-4 w-full rounded-lg border border-[#c6dfdc] px-4 py-3 text-sm">Sign out</button>
          </section>
        ) : (
          <div className="mt-9 space-y-6">
          {mfaFactorId ? <section className="rounded-2xl border border-[#d4e9e7] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Account security</p><p className="mt-1 text-sm text-[#315c5e]">Authenticator verified · required at each sign-in</p></div>
              <span className="rounded-full bg-[#e8f5ed] px-3 py-1.5 text-xs font-semibold text-[#376548]">Protected</span>
            </div>
            <details className="mt-4 border-t border-[#e5f0ef] pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-[#315c5e]">Change admin password</summary>
              <p className="mt-3 text-sm leading-6 text-[#587276]">Leave these fields alone unless you want to change your password.</p>
              <form onSubmit={saveAdminPassword} className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">New password
                  <input type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
                </label>
                <label className="block text-sm font-medium">Confirm new password
                  <input type="password" autoComplete="new-password" minLength={12} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
                </label>
                <button type="submit" disabled={passwordSaving} className="rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50 sm:col-span-2 sm:justify-self-start">{passwordSaving ? "Saving password…" : "Save new password"}</button>
              </form>
              {passwordMessage && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{passwordMessage}</p>}
            </details>
          </section> : <>
          <section className="rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Account setup · step 1 of 2</p>
            <h2 className="mt-2 font-serif text-2xl">{passwordStepDone ? "Password step complete" : "Set your admin password"}</h2>
            {passwordStepDone ? <p className="mt-2 text-sm leading-6 text-[#587276]">Next, connect your authenticator app in step 2.</p> : <>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#587276]">Choose a password of at least 12 characters. If you already set one, continue to step 2 below.</p>
              <form onSubmit={saveAdminPassword} className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">New password
                  <input type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
                </label>
                <label className="block text-sm font-medium">Confirm new password
                  <input type="password" autoComplete="new-password" minLength={12} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
                </label>
                <button type="submit" disabled={passwordSaving} className="rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50 sm:col-span-2 sm:justify-self-start">{passwordSaving ? "Saving password…" : "Save admin password"}</button>
              </form>
              <button type="button" onClick={() => setPasswordStepDone(true)} className="mt-4 text-sm font-semibold text-[#147e86] underline underline-offset-2">I already set my password — continue</button>
            </>}
            {passwordMessage && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{passwordMessage}</p>}
          </section>
          <section className="rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Account setup · step 2 of 2</p>
            <h2 className="mt-2 font-serif text-2xl">Authenticator app</h2>
            {!passwordStepDone ? <p className="mt-2 text-sm leading-6 text-[#587276]">Complete step 1 above, or choose “I already set my password — continue,” then connect your authenticator.</p> : <>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#587276]">Use Microsoft Authenticator, Google Authenticator, or 1Password. You will need its rotating code at each sign-in.</p>
              {!mfaEnrollment ? <button type="button" onClick={beginMfaEnrollment} disabled={mfaBusy} className="mt-5 rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50">{mfaBusy ? "Starting setup…" : "Set up authenticator app"}</button> : <form onSubmit={verifyMfaEnrollment} className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-5 rounded-xl bg-[#f5faf9] p-4">
                  <img src={mfaEnrollment.qrCode} alt="Authenticator setup QR code" width={164} height={164} className="rounded-lg border border-[#d4e9e7] bg-white p-2" />
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Scan this code in your authenticator app</p><p className="mt-2 text-xs leading-5 text-[#587276]">Or enter this setup key manually. Keep it private.</p><code className="mt-2 block break-all rounded bg-white p-2 text-xs">{mfaEnrollment.secret}</code></div>
                </div>
                <label className="block text-sm font-medium">Authenticator code
                  <input inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 tracking-[.3em] outline-none focus:border-[#1499a2] sm:max-w-xs" />
                </label>
                <div className="flex flex-wrap gap-3"><button type="submit" disabled={mfaBusy || mfaCode.length !== 6} className="rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50">{mfaBusy ? "Verifying…" : "Verify and enable MFA"}</button><button type="button" onClick={() => { setMfaEnrollment(null); setMfaCode(""); }} className="rounded-lg border border-[#d4e9e7] px-5 py-3 text-sm">Cancel setup</button></div>
              </form>}
            </>}
            {mfaMessage && !mfaRequired && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{mfaMessage}</p>}
          </section>
          </>}
          {mfaFactorId ? <>
          <section className="rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Booking settings</p><h2 className="mt-2 font-serif text-2xl">Available days</h2><p className="mt-2 max-w-xl text-sm leading-6 text-[#587276]">Select every day Zeina is accepting requests. Changes will affect the public booking form after saving.</p></div>
              <span className="rounded-full bg-[#effbfa] px-3 py-2 text-xs font-semibold text-[#1a747a]">7-day advance notice</span>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {DAYS.map((day, index) => {
                const active = days.includes(index);
                return <button key={day} type="button" aria-pressed={active} onClick={() => toggleDay(index)} className={active ? "rounded-xl border-2 border-[#1499a2] bg-[#e5f7f5] px-4 py-4 text-left font-semibold text-[#155e62]" : "rounded-xl border border-[#d4e9e7] bg-white px-4 py-4 text-left text-[#587276] hover:border-[#84c6c5]"}>
                  <span className="block text-xs uppercase tracking-wide">{active ? "Open" : "Closed"}</span><span className="mt-1 block">{day}</span>
                </button>;
              })}
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" onClick={saveSchedule} disabled={saving || days.length === 0} className="rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save availability"}</button>
              <button type="button" onClick={() => setDays(DEFAULT_DAYS)} className="rounded-lg border border-[#d4e9e7] px-5 py-3 text-sm">Open all seven days</button>
            </div>
            {message && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{message}</p>}
            <div className="mt-8 border-t border-[#e5f0ef] pt-5 text-xs leading-5 text-[#748b8d]">Customer booking details are visible only to this signed-in admin account.</div>
          </section>
          <section className="mt-6 rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Calendar connection</p>
            <h2 className="mt-2 font-serif text-2xl">Sync confirmed appointments</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#587276]">Create a private subscription link for Google Calendar, Apple Calendar, or Outlook. It includes confirmed appointments only, excludes test requests, and leaves out customer contact details. Calendar apps refresh subscriptions periodically.</p>
            <button type="button" onClick={() => void createCalendarFeedLink()} disabled={calendarFeedBusy} className="mt-5 rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50">{calendarFeedBusy ? "Creating link…" : "Create private calendar link"}</button>
            {calendarFeedUrl && <label className="mt-4 block text-sm font-medium text-[#315c5e]">Calendar subscription URL<input readOnly value={calendarFeedUrl} onFocus={(event) => event.currentTarget.select()} className="mt-1 w-full rounded-lg border border-[#c6dfdc] px-3 py-2 text-xs font-normal text-[#587276]" /></label>}
            {calendarFeedMessage && <p role="status" className="mt-3 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{calendarFeedMessage}</p>}
            <p className="mt-3 text-xs leading-5 text-[#748b8d]">Calendar entries use an estimated one-hour block until service durations are confirmed. Keep the subscription URL private; anyone with it can see confirmed appointment names, services, and times.</p>
          </section>
          <section className="overflow-hidden rounded-2xl border border-[#d4e9e7] bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5f0ef] px-6 py-5 sm:px-8">
              <div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Customer requests</p><h2 className="mt-1 font-serif text-2xl">Appointments</h2><p className="mt-1 text-sm text-[#587276]">Requests are not confirmed appointments until Zeina agrees the time with the customer.</p></div>
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#effbfa] px-3 py-2 text-xs font-semibold text-[#1a747a]">{filteredBookings.length} {filteredBookings.length === 1 ? "request" : "requests"}</span><button type="button" aria-pressed={showTestBookings} onClick={() => setShowTestBookings((value) => !value)} className={`rounded-lg border px-3 py-2 text-xs ${showTestBookings ? "border-[#c99a65] bg-[#fff7e5] text-[#765e2c]" : "border-[#c6dfdc] text-[#587276]"}`}>{showTestBookings ? "Hide test requests" : `Show test requests (${bookings.filter((item) => item.is_test).length})`}</button><div className="flex rounded-lg border border-[#c6dfdc] p-1"><button type="button" aria-pressed={appointmentView === "list"} onClick={() => setAppointmentView("list")} className={`rounded-md px-3 py-1.5 text-xs ${appointmentView === "list" ? "bg-[#e5f7f5] font-semibold text-[#155e62]" : "text-[#587276]"}`}>List</button><button type="button" aria-pressed={appointmentView === "calendar"} onClick={() => setAppointmentView("calendar")} className={`rounded-md px-3 py-1.5 text-xs ${appointmentView === "calendar" ? "bg-[#e5f7f5] font-semibold text-[#155e62]" : "text-[#587276]"}`}>Calendar</button></div><button type="button" onClick={loadBookings} disabled={bookingsLoading} className="rounded-lg border border-[#c6dfdc] px-4 py-2 text-sm disabled:opacity-50">{bookingsLoading ? "Refreshing…" : "Refresh"}</button></div>
            </div>
            {appointmentView === "calendar" && <div className="border-b border-[#e5f0ef] px-6 py-5 sm:px-8">
              <div className="mb-4 flex items-center justify-between gap-3"><button type="button" onClick={() => moveCalendarMonth(-1)} className="rounded-lg border border-[#c6dfdc] px-3 py-2 text-sm" aria-label="Previous month">←</button><h3 className="font-serif text-xl">{calendarMonthKey ? new Date(Number(calendarMonthKey.slice(0, 4)), Number(calendarMonthKey.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "Calendar"}</h3><button type="button" onClick={() => moveCalendarMonth(1)} className="rounded-lg border border-[#c6dfdc] px-3 py-2 text-sm" aria-label="Next month">→</button></div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wide text-[#748b8d] sm:gap-2">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day} className="py-2">{day}</span>)}</div>
              <div className="grid grid-cols-7 gap-1 sm:gap-2">{calendarCells.map((day, index) => {
                const dayBookings = day ? filteredBookings.filter((booking) => booking.preferred_date === day) : [];
                const selected = day === calendarSelectedDate;
                return day ? <button key={day} type="button" onClick={() => setCalendarSelectedDate(day)} aria-pressed={selected} className={`min-h-16 rounded-lg border p-1.5 text-left sm:min-h-20 sm:p-2 ${selected ? "border-[#1499a2] bg-[#e5f7f5] ring-1 ring-[#1499a2]" : "border-[#edf2ef] hover:border-[#9ecfcd]"}`}><span className="text-xs font-semibold">{Number(day.slice(8, 10))}</span>{dayBookings.length > 0 && <span className="mt-1 block rounded bg-white/80 px-1 py-0.5 text-[9px] leading-4 text-[#155e62] sm:text-[10px]">{dayBookings.length} {dayBookings.length === 1 ? "booking" : "bookings"}</span>}</button> : <span key={`empty-${index}`} className="min-h-16 sm:min-h-20" />;
              })}</div>
              <p className="mt-4 text-sm font-medium text-[#315c5e]">{calendarSelectedDate ? new Date(`${calendarSelectedDate}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "Select a day"} · {bookingsForSelectedDate.length} {bookingsForSelectedDate.length === 1 ? "appointment" : "appointments"}</p>
            </div>}
            {bookingsMessage && <p role="status" className="mx-6 mt-5 rounded-lg bg-[#fff7e5] p-3 text-sm leading-5 text-[#765e2c] sm:mx-8">{bookingsMessage}</p>}
            {bookingsLoading && bookings.length === 0 ? <p className="px-6 py-10 text-center text-sm text-[#748b8d]">Loading booking requests…</p> : bookings.length === 0 ? <div className="px-6 py-12 text-center"><h3 className="font-serif text-xl">No booking requests yet</h3><p className="mt-2 text-sm text-[#748b8d]">New customer requests will appear here.</p></div> : visibleBookings.length === 0 ? <div className="px-6 py-10 text-center text-sm text-[#748b8d]">No requests on this day.</div> : (
              <div className="divide-y divide-[#e5f0ef]">
                {visibleBookings.map((booking) => <article key={booking.id} className={`grid gap-4 px-6 py-6 sm:px-8 lg:grid-cols-[1fr_1fr_auto] lg:items-start ${booking.is_test ? "bg-[#fffaf0]" : ""}`}>
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{booking.customer_name}</h3><span className="rounded-full bg-[#effbfa] px-2.5 py-1 text-[11px] font-semibold capitalize text-[#1a747a]">{booking.status}</span>{booking.is_test && <span className="rounded-full bg-[#f4e5c6] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#765e2c]">Test request · no real payment</span>}<button type="button" onClick={() => void toggleTestBooking(booking)} className="text-xs font-semibold text-[#147e86] underline underline-offset-2">{booking.is_test ? "Mark as regular request" : "Mark as test"}</button></div>
                    <a className="mt-2 block break-all text-sm text-[#147e86] underline underline-offset-2" href={`mailto:${booking.customer_email}`}>{booking.customer_email}</a>
                    {booking.customer_phone && <p className="mt-1 text-sm text-[#587276]">Phone: <a className="font-medium text-[#147e86] underline underline-offset-2" href={`tel:${booking.customer_phone}`}>{booking.customer_phone}</a></p>}
                    {booking.customer_whatsapp && <p className="mt-1 text-sm text-[#587276]">WhatsApp: {booking.customer_whatsapp}</p>}
                    <p className="mt-3 text-xs text-[#748b8d]">Sent {new Date(booking.created_at).toLocaleString("en-GB")}</p>
                  </div>
                  <div className="space-y-1 text-sm text-[#315c5e]">
                    <p className="font-semibold">{booking.service}{booking.size ? ` · ${booking.size}` : ""}</p>
                    <p>{new Date(`${booking.preferred_date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} at {booking.preferred_time.slice(0, 5)}</p>
                    <p>Estimated price: {booking.estimated_price == null ? "to confirm" : `£${booking.estimated_price}`}</p>
                    {booking.status === "confirmed" && <div className="mt-3 rounded-lg border border-[#c6dfdc] bg-[#f7faf9] p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#155e62]">Stripe deposit · test mode only</p>
                      <p className="mt-1 text-xs text-[#587276]">Sandbox only: no real charge or payout. Customers open their private booking page to test checkout after confirmation.</p>
                      <p className="mt-2 text-sm font-semibold capitalize">Status: {(booking.deposit_status ?? "not_requested").replaceAll("_", " ")}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {booking.stripe_checkout_session_id && <button type="button" onClick={() => void manageTestDeposit(booking.id)} disabled={updatingDeposit === booking.id} className="rounded-lg border border-[#c6dfdc] px-3 py-2 text-xs disabled:opacity-50">{updatingDeposit === booking.id ? "Checking…" : "Refresh test status"}</button>}
                      </div>
                    </div>}
                    {booking.addons?.length > 0 && <p>Add-ons: {booking.addons.join(", ")}</p>}
                    {(booking.hair_colour || booking.hair_colour_custom) && <p>Hair colour: {booking.hair_colour_custom || booking.hair_colour}</p>}
                    <p>{booking.location_type === "home" ? `Home service${booking.address ? ` · ${booking.address}` : ""}` : "Zeina’s location, Walsall WS2"}</p>
                    {booking.notes && <p className="whitespace-pre-wrap pt-2">Notes: {booking.notes}</p>}
                  </div>
                  <label className="text-xs font-medium text-[#587276]">Update request status
                    <select value={booking.status} disabled={updatingBooking === booking.id} onChange={(event) => updateBookingStatus(booking.id, event.target.value as BookingStatus)} className="mt-2 block w-full rounded-lg border border-[#d4e9e7] bg-white px-3 py-2.5 text-sm capitalize text-[#17383b] disabled:opacity-50">
                      {BOOKING_STATUSES.map((status) => <option key={status} value={status} className="capitalize">{status}</option>)}
                    </select>
                  </label>
                  <details className="rounded-lg bg-[#f7faf9] px-3 py-2 text-xs text-[#587276] lg:col-span-3">
                    <summary className="cursor-pointer font-semibold">Notification delivery history ({notificationLogs.filter((log) => log.booking_id === booking.id).length})</summary>
                    <div className="mt-2 space-y-2">
                      {notificationLogs.filter((log) => log.booking_id === booking.id).length === 0 ? <p>No notifications recorded for this request yet.</p> : notificationLogs.filter((log) => log.booking_id === booking.id).map((log) => <p key={log.id} className="flex flex-wrap justify-between gap-2 border-t border-[#e5f0ef] pt-2"><span>{log.event_type === "appointment_reminder" ? "Reminder" : `Status: ${log.appointment_status ?? "updated"}`} · {log.channel} · {log.recipient}</span><span className="capitalize">{log.delivery_status}{log.error_message ? ` · ${log.error_message}` : ""} · {new Date(log.created_at).toLocaleString("en-GB")}</span></p>)}
                    </div>
                  </details>
                </article>)}
              </div>
            )}
          </section>
          </> : <section className="rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8"><p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Secure access required</p><h2 className="mt-2 font-serif text-2xl">Enable two-step sign-in to continue</h2><p className="mt-2 text-sm leading-6 text-[#587276]">Appointments and availability stay locked until you verify an authenticator app above. This is also enforced by the database.</p></section>}
          </div>
        )}
      </div>
    </main>
  );
}
