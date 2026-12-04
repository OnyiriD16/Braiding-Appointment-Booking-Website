"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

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
  created_at: string;
};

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
  const [passwordMessage, setPasswordMessage] = useState("");
  const [sessionEmail, setSessionEmail] = useState("");
  const [days, setDays] = useState<number[]>(DEFAULT_DAYS);
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsMessage, setBookingsMessage] = useState("");
  const [updatingBooking, setUpdatingBooking] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [message, setMessage] = useState("");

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
    const { data, error } = await supabase.from("zeina_booking_requests")
      .select("*").order("created_at", { ascending: false });
    if (error) {
      setBookingsMessage("Booking requests are not available yet. Apply the booking requests database setup in Supabase.");
    } else {
      setBookings(data as BookingRequest[]);
      setBookingsMessage("");
    }
    setBookingsLoading(false);
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    async function checkSession() {
      if (!supabase) { setLoading(false); return; }
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      if (data.session?.user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        setSessionEmail(data.session.user.email);
        await loadSchedule();
        await loadBookings();
      } else if (data.session) {
        await supabase.auth.signOut();
        setMessage("That account is not authorised for this admin page.");
      }
      setLoading(false);
    }
    checkSession();
    const { data: listener } = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      if (session?.user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        setSessionEmail(session.user.email);
        window.setTimeout(() => { void loadSchedule(); void loadBookings(); }, 0);
      } else {
        setSessionEmail("");
        if (session) {
          setMessage("That account is not authorised for this admin page.");
          void supabase?.auth.signOut();
        }
      }
    }) ?? { data: { subscription: { unsubscribe() {} } } };
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [supabase, loadSchedule, loadBookings]);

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
      setPasswordMessage("Admin password saved. You can use it the next time you sign in.");
    } catch {
      setPasswordMessage("Could not save the password. Check your connection and try again.");
    } finally {
      setPasswordSaving(false);
    }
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

  async function updateBookingStatus(id: string, status: BookingStatus) {
    if (!supabase || !sessionEmail) return;
    setUpdatingBooking(id);
    setBookingsMessage("");
    const { error } = await supabase.from("zeina_booking_requests")
      .update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) {
      setBookingsMessage("Could not update this request. Please try again.");
    } else {
      setBookings((current) => current.map((booking) => booking.id === id ? { ...booking, status } : booking));
    }
    setUpdatingBooking("");
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setSessionEmail("");
    setPassword("");
    setMessage("You have signed out.");
  }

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
        ) : (
          <div className="mt-9 space-y-6">
          <section className="rounded-2xl border border-[#d4e9e7] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Account security</p>
            <h2 className="mt-2 font-serif text-2xl">Create or update admin password</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#587276]">You are signed in as the authorised admin. Choose a password of at least 12 characters. Your password is stored and checked by Supabase Auth.</p>
            <form onSubmit={saveAdminPassword} className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">New password
                <input type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
              </label>
              <label className="block text-sm font-medium">Confirm new password
                <input type="password" autoComplete="new-password" minLength={12} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-[#d4e9e7] px-3 py-3 outline-none focus:border-[#1499a2]" />
              </label>
              <button type="submit" disabled={passwordSaving} className="rounded-lg bg-[#1499a2] px-5 py-3 font-semibold text-white disabled:opacity-50 sm:col-span-2 sm:justify-self-start">{passwordSaving ? "Saving password…" : "Save admin password"}</button>
            </form>
            {passwordMessage && <p role="status" className="mt-4 rounded-lg bg-[#effbfa] p-3 text-sm leading-5 text-[#315c5e]">{passwordMessage}</p>}
          </section>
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
          <section className="overflow-hidden rounded-2xl border border-[#d4e9e7] bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5f0ef] px-6 py-5 sm:px-8">
              <div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#1499a2]">Customer requests</p><h2 className="mt-1 font-serif text-2xl">Appointments</h2><p className="mt-1 text-sm text-[#587276]">Requests are not confirmed appointments until Zeina agrees the time with the customer.</p></div>
              <div className="flex items-center gap-3"><span className="rounded-full bg-[#effbfa] px-3 py-2 text-xs font-semibold text-[#1a747a]">{bookings.length} {bookings.length === 1 ? "request" : "requests"}</span><button type="button" onClick={loadBookings} disabled={bookingsLoading} className="rounded-lg border border-[#c6dfdc] px-4 py-2 text-sm disabled:opacity-50">{bookingsLoading ? "Refreshing…" : "Refresh"}</button></div>
            </div>
            {bookingsMessage && <p role="status" className="mx-6 mt-5 rounded-lg bg-[#fff7e5] p-3 text-sm leading-5 text-[#765e2c] sm:mx-8">{bookingsMessage}</p>}
            {bookingsLoading && bookings.length === 0 ? <p className="px-6 py-10 text-center text-sm text-[#748b8d]">Loading booking requests…</p> : bookings.length === 0 ? <div className="px-6 py-12 text-center"><h3 className="font-serif text-xl">No booking requests yet</h3><p className="mt-2 text-sm text-[#748b8d]">New customer requests will appear here.</p></div> : (
              <div className="divide-y divide-[#e5f0ef]">
                {bookings.map((booking) => <article key={booking.id} className="grid gap-4 px-6 py-6 sm:px-8 lg:grid-cols-[1fr_1fr_auto] lg:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{booking.customer_name}</h3><span className="rounded-full bg-[#effbfa] px-2.5 py-1 text-[11px] font-semibold capitalize text-[#1a747a]">{booking.status}</span></div>
                    <a className="mt-2 block break-all text-sm text-[#147e86] underline underline-offset-2" href={`mailto:${booking.customer_email}`}>{booking.customer_email}</a>
                    {booking.customer_phone && <p className="mt-1 text-sm text-[#587276]">Phone: {booking.customer_phone}</p>}
                    {booking.customer_whatsapp && <p className="mt-1 text-sm text-[#587276]">WhatsApp: {booking.customer_whatsapp}</p>}
                    <p className="mt-3 text-xs text-[#748b8d]">Sent {new Date(booking.created_at).toLocaleString("en-GB")}</p>
                  </div>
                  <div className="space-y-1 text-sm text-[#315c5e]">
                    <p className="font-semibold">{booking.service}{booking.size ? ` · ${booking.size}` : ""}</p>
                    <p>{new Date(`${booking.preferred_date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} at {booking.preferred_time.slice(0, 5)}</p>
                    <p>Estimated price: {booking.estimated_price == null ? "to confirm" : `£${booking.estimated_price}`}</p>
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
                </article>)}
              </div>
            )}
          </section>
          </div>
        )}
      </div>
    </main>
  );
}
