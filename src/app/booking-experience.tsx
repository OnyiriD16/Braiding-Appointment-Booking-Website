"use client";

import { useMemo, useState, type FormEvent } from "react";

const services = [
  { id: "knotless", name: "Knotless braids", detail: "A lightweight, knotless finish.", sizes: [["Small", 90], ["Medium", 80], ["Large", 70]] },
  { id: "boho", name: "Boho braids", detail: "Braids with a soft, curly finish.", sizes: [["Small", 95], ["Medium", 85], ["Large", 75]] },
  { id: "fulani", name: "Fulani braids", detail: "A detailed Fulani-inspired braided style.", sizes: [["Small", 85], ["Smedium", 75], ["Medium", 65]] },
  { id: "twists", name: "Island twists", detail: "A textured, island-inspired twist style.", sizes: [["Small", 90], ["Medium", 80], ["Large", 70]] },
  { id: "curls", name: "French curls", detail: "Braids finished with a curled look.", sizes: [["Small", 85], ["Smedium", 75], ["Medium", 65]] },
  { id: "miracle", name: "Miracle knots", detail: "A knotless style with a neat finish.", sizes: [["Small", 95], ["Medium", 85]] },
  { id: "cornrows", name: "Men’s cornrows", detail: "Cornrow styling.", sizes: [["Cornrows", 35]] },
  { id: "mens-twist", name: "Men’s twist / braids", detail: "Twist or braid styling.", sizes: [["Twist / braids", 40]] },
] as const;
const addons = [["Mixed colour (2+ colours)", 5], ["Extra boho", 15], ["Beads", 10], ["Blow dry", 10], ["Custom colour", 10]] as const;
const provisionalDays = [0, 1, 2, 3, 4, 5, 6];
const slots = Array.from({ length: 12 }, (_, i) => `${String(i + 8).padStart(2, "0")}:00`);
type Day = { key: string; weekday: string; date: string; month: string };

function nextDays(): Day[] {
  const days: Day[] = [];
  for (let offset = 7; days.length < 9; offset += 1) {
    const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + offset);
    if (!provisionalDays.includes(date.getDay())) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    days.push({ key, weekday: new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date), date: new Intl.DateTimeFormat("en-GB", { day: "numeric" }).format(date), month: new Intl.DateTimeFormat("en-GB", { month: "short" }).format(date) });
  }
  return days;
}
function money(value: number) { return `£${value}`; }

export default function BookingExperience() {
  const [days] = useState<Day[]>(nextDays);
  const [serviceId, setServiceId] = useState<string>(services[0].id);
  const [size, setSize] = useState<string>(services[0].sizes[1][0]);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [dateKey, setDateKey] = useState(() => nextDays()[0]?.key ?? "");
  const [time, setTime] = useState("");
  const [location, setLocation] = useState("studio");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifySms, setNotifySms] = useState(false);
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");
  const service = services.find((item) => item.id === serviceId) ?? services[0];
  const selectedDay = days.find((item) => item.key === dateKey);
  const optionPrice = service.sizes.find(([label]) => label === size)?.[1] ?? service.sizes[0][1];
  const price = optionPrice + selectedAddons.reduce((total, item) => total + (addons.find(([label]) => label === item)?.[1] ?? 0), 0);
  const dateLabel = useMemo(() => selectedDay ? `${selectedDay.weekday}, ${selectedDay.date} ${selectedDay.month}` : "Choose a date", [selectedDay]);
  const canSubmit = Boolean(selectedDay && time && name.trim() && email.trim() && (notifyEmail || (notifySms && phone.trim())) && (location !== "home" || address.trim()));
  function chooseService(id: string) {
    const next = services.find((item) => item.id === id); if (!next) return;
    setServiceId(id); setSize(next.sizes[0][0]); setSelectedAddons([]);
  }
  function toggleAddon(addon: string) { setSelectedAddons((current) => current.includes(addon) ? current.filter((item) => item !== addon) : [...current, addon]); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!canSubmit || !selectedDay || submitting) return;
    setSubmitMessage(""); setSubmitting(true);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(), email: email.trim(), phone: phone.trim(),
          service: service.name, size, addons: selectedAddons, price,
          locationType: location, address: address.trim(), date: selectedDay.key,
          time, notes: note.trim(), notifyEmail, notifySms,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "We couldn’t save your request. Please try again.");
      setConfirmed(true);
    } catch (error) {
      setSubmitMessage(error instanceof Error ? error.message : "We couldn’t save your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }
  function reset() { setConfirmed(false); setTime(""); setName(""); setEmail(""); setPhone(""); setNotifyEmail(true); setNotifySms(false); setNote(""); setAddress(""); setSubmitMessage(""); }

  return <main id="top" className="min-h-screen overflow-hidden bg-[#f8f6f1] text-[#242923]">
    <div className="bg-[#273a30] px-4 py-2 text-center text-[11px] tracking-wide text-white/80">ZEINA BRAIDS · Appointment requests · pending until confirmed</div>
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
      <a className="flex items-center gap-3" href="#top" aria-label="Zeina Braids home"><span className="grid size-10 place-items-center rounded-full bg-[#2d4437] font-serif text-xl text-white">Z</span><span><span className="block text-sm font-semibold tracking-wide">ZEINA BRAIDS</span><span className="mt-0.5 block text-[10px] tracking-[0.2em] text-[#7a8079]">BRAIDING · WALSALL</span></span></a>
      <nav className="hidden items-center gap-7 sm:flex" aria-label="Main navigation"><a className="text-sm text-[#59635b] hover:text-[#253a30]" href="#services">Styles & prices</a><a className="text-sm text-[#59635b] hover:text-[#253a30]" href="#gallery">Gallery</a><a className="text-sm text-[#59635b] hover:text-[#253a30]" href="#about">Visit</a><a className="rounded-full bg-[#2d4437] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#21362a]" href="#booking">Book an appointment</a></nav>
      <a className="rounded-full bg-[#2d4437] px-4 py-2.5 text-xs font-medium text-white sm:hidden" href="#booking">Book now</a>
    </header>

    <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 pb-16 pt-8 sm:px-8 sm:pb-24 sm:pt-14 lg:grid-cols-[1fr_0.9fr] lg:px-12">
      <div className="relative z-10"><p className="mb-6 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-[#728174]"><span className="h-px w-8 bg-[#a8b5a9]"/>Braiding in Walsall · WS2</p><h1 className="max-w-xl font-serif text-5xl leading-[1.03] tracking-[-0.04em] text-[#253a30] sm:text-7xl">Braids made <span className="italic text-[#718372]">for you.</span></h1><p className="mt-6 max-w-md text-base leading-7 text-[#6b716a] sm:text-lg sm:leading-8">Explore Zeina’s braid styles, choose your size and request an appointment. Select a home visit or an appointment in the Walsall WS2 area.</p><div className="mt-8 flex flex-wrap gap-3"><a href="#booking" className="rounded-full bg-[#2d4437] px-6 py-3.5 text-sm font-medium text-white hover:bg-[#21362a]">Find your appointment <span aria-hidden="true">→</span></a><a href="#services" className="rounded-full border border-[#cfd7cf] px-6 py-3.5 text-sm font-medium text-[#385445] hover:bg-white">Explore braid styles</a></div><p className="mt-8 text-xs text-[#858b82]">Appointments: 3 days per week · 8 am–7 pm · book at least 7 days ahead</p><p className="mt-2 text-[10px] text-[#9a9e97]">Tue / Thu / Sat shown as provisional sample days; confirm Zeina’s actual schedule.</p></div>
      <div className="hero-art relative min-h-[330px] overflow-hidden rounded-[2rem] sm:min-h-[490px]"><div className="hero-orbit"/><div className="hero-shape"/><div className="hero-caption"><span>ZEINA BRAIDS</span><b>Your next look.</b></div><div className="hero-tag">[Add an approved braid photo]</div></div>
    </section>

    <section id="services" className="bg-white px-5 py-16 sm:px-8 sm:py-24"><div className="mx-auto max-w-7xl"><div className="flex flex-wrap items-end justify-between gap-5"><div><p className="eyebrow">Braiding menu</p><h2 className="section-title">Find your next style.</h2></div><p className="max-w-sm text-sm leading-6 text-[#7b8179]">Prices below are from the information already provided. Confirm the final price, length, hair and preparation details with Zeina before booking.</p></div><div className="mt-9 grid gap-3 md:grid-cols-2">{services.map((item, index) => <article key={item.id} className="service-card"><span className="service-num">0{index + 1}</span><div className="flex-1"><h3>{item.name}</h3><p>{item.detail}</p><span className="service-meta">{item.sizes.map(([label, amount]) => `${label} ${money(amount)}`).join(" · ")}</span></div><strong>From {money(Math.min(...item.sizes.map(([, amount]) => amount)))}<small>size affects price</small></strong></article>)}</div><div className="mt-7 rounded-2xl bg-[#f6f6f1] p-5"><p className="text-sm font-medium text-[#465548]">Optional add-ons</p><p className="mt-2 text-xs leading-6 text-[#727a71]">Mixed colour (2+ colours) £5 · Extra boho £15 · Beads £10 · Blow dry £10 · Custom colour £10. Confirm availability and final total when booking.</p></div></div></section>

    <section id="gallery" className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-24 lg:px-12"><p className="eyebrow">The lookbook</p><div className="flex flex-wrap items-end justify-between gap-4"><h2 className="section-title">Zeina’s braid styles.</h2><p className="max-w-sm text-sm leading-6 text-[#7b8179]">Photo placeholders · replace with Zeina’s approved work photos.</p></div><div className="mt-9 grid grid-cols-2 gap-3 md:grid-cols-4">{["KNOTLESS BRAIDS", "BOHO BRAIDS", "FULANI BRAIDS", "TWISTS & CORNROWS"].map((label, index) => <div key={label} className={`gallery-tile gallery-${index + 1}`}><span>{label}</span><i>Photo placeholder</i></div>)}</div></section>

    <section id="about" className="bg-[#e9ede5] px-5 py-16 sm:px-8 sm:py-24"><div className="mx-auto grid max-w-7xl gap-10 md:grid-cols-[0.8fr_1fr] md:items-center"><div className="about-art"><span>[ZEINA’S PHOTO]</span></div><div><p className="eyebrow">Where appointments happen</p><h2 className="section-title">Braiding in Walsall.</h2><p className="mt-5 max-w-xl text-sm leading-7 text-[#687269]">Appointments are based in Walsall WS2, with a home-service option. The exact address, travel charges and service area need to be confirmed with Zeina.</p><div className="mt-7 rounded-2xl border border-[#d8dfd4] bg-white/70 p-5"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#738173]">Contact detail to verify</p><p className="mt-2 text-sm text-[#58645a]">daniel.onyiri@outlook.com</p><p className="mt-1 text-xs leading-5 text-[#858b82]">This is the email listed in the earlier questionnaire, but it has not been confirmed as Zeina’s business contact. Replace or confirm before launch.</p></div></div></div></section>

    <section id="booking" className="px-5 py-16 sm:px-8 sm:py-24"><div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.65fr_1fr] lg:gap-16"><div className="pt-5"><p className="eyebrow">Appointment request · demo</p><h2 className="section-title">Let’s get you booked.</h2><p className="mt-5 max-w-sm text-sm leading-7 text-[#737b72]">Pick a braid style, size, time and location. This demo cannot check Zeina’s real calendar or confirm a booking.</p><div className="mt-8 rounded-2xl border border-[#e0e4dc] bg-white p-5"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#738173]">Deposit and balance</p><p className="mt-2 text-sm leading-6 text-[#747a72]">The stated policy is a £10 non-refundable deposit by bank transfer to secure a real appointment, with the remaining balance paid in cash. No payment is taken here. Cancellation and rescheduling terms still need confirmation.</p></div><p className="mt-5 text-xs text-[#939990]">Sample schedule: 3 days per week, 8 am–7 pm, at least 7 days’ notice. Tue / Thu / Sat are provisional days.</p></div>
    <div className="rounded-[1.75rem] border border-[#e2e4dd] bg-white p-5 shadow-[0_18px_55px_rgba(37,58,48,0.06)] sm:p-8 lg:p-9">{confirmed ? <div className="flex min-h-[560px] flex-col items-center justify-center text-center"><div className="grid size-16 place-items-center rounded-full bg-[#edf2eb] text-2xl text-[#385445]">✓</div><p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#718372]">Request submitted</p><h3 className="mt-3 font-serif text-4xl tracking-tight text-[#253a30]">Thank you, {name.split(" ")[0]}.</h3><p className="mt-4 max-w-sm text-sm leading-6 text-[#747a72]">Your request for {dateLabel} at {time}, for {service.name} · {size}, has been sent to Zeina. It is not confirmed until she replies. You’ll receive updates through the channels you selected.</p><div className="mt-5 rounded-2xl bg-[#f6f7f3] px-4 py-3 text-left text-xs leading-6 text-[#747a72]">Estimated style price: {money(price)}<br/>No payment was taken. Deposit details will be shared after Zeina confirms the appointment.<br/>Location: {location === "home" ? "Home service request" : "Walsall WS2 area"}</div><button onClick={reset} className="mt-8 rounded-full border border-[#cfd7cf] px-6 py-3 text-sm font-medium text-[#385445] hover:bg-[#f4f6f2]">Make another request</button></div> : <form onSubmit={submit}>
      <div className="flex items-start justify-between gap-4"><div><p className="eyebrow">Choose a style and time</p><h3 className="mt-2 font-serif text-3xl tracking-tight text-[#253a30]">Request an appointment</h3></div><span className="rounded-full bg-[#f3f5f0] px-3 py-1.5 text-[11px] font-medium text-[#667768]">DEMO</span></div>
      <div className="mt-7 space-y-2">{services.map((item) => { const active = item.id === serviceId; const from = Math.min(...item.sizes.map(([, amount]) => amount)); return <button key={item.id} type="button" onClick={() => chooseService(item.id)} aria-pressed={active} className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${active ? "border-[#708573] bg-[#f5f7f3] ring-1 ring-[#708573]" : "border-[#e7e9e3] hover:border-[#b9c5b8]"}`}><span><b className="block text-sm font-medium text-[#303a32]">{item.name}</b><span className="mt-1 block text-xs text-[#82877f]">{item.sizes.map(([label]) => label).join(" · ")}</span></span><b className="text-sm text-[#344439]">From {money(from)}</b></button>; })}</div>
      {service.sizes.length > 1 && <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold">Choose size</legend><div className="flex flex-wrap gap-2">{service.sizes.map(([label, amount]) => <button key={label} type="button" onClick={() => setSize(label)} aria-pressed={size === label} className={`rounded-full border px-4 py-2 text-xs ${size === label ? "border-[#385445] bg-[#edf2eb] font-semibold text-[#385445]" : "border-[#e7e9e3] text-[#59625a]"}`}>{label} · {money(amount)}</button>)}</div></fieldset>}
      <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold">Add-ons <span className="font-normal text-[#92978f]">Optional</span></legend><div className="grid gap-2 sm:grid-cols-2">{addons.map(([label, amount]) => <label key={label} className="flex items-center gap-2 rounded-xl border border-[#eceee8] px-3 py-2.5 text-xs text-[#626b62]"><input type="checkbox" checked={selectedAddons.includes(label)} onChange={() => toggleAddon(label)} className="accent-[#385445]"/>{label} <span className="ml-auto">+{money(amount)}</span></label>)}</div></fieldset>
      <div className="mt-6"><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-semibold">Choose a date</h4><span className="text-xs text-[#92978f]">At least 7 days ahead</span></div><div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{days.map((item) => <button key={item.key} type="button" onClick={() => { setDateKey(item.key); setTime(""); }} aria-pressed={item.key === dateKey} className={`rounded-xl border py-2.5 ${item.key === dateKey ? "border-[#385445] bg-[#385445] text-white" : "border-[#e7e9e3] text-[#555f56] hover:border-[#9eae9e]"}`}><span className="block text-[10px] uppercase">{item.weekday}</span><span className="mt-1 block text-base font-semibold">{item.date}</span><span className="text-[10px]">{item.month}</span></button>)}</div><p className="mt-2 text-[10px] text-[#9a9e97]">Tue / Thu / Sat are provisional sample days; actual weekdays are not confirmed.</p></div>
      <div className="mt-5"><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-semibold">Choose a time</h4><span className="text-xs text-[#92978f]">Sample slots · 8 am–7 pm</span></div><div className="grid grid-cols-4 gap-2 sm:grid-cols-6">{slots.map((slot) => <button key={slot} type="button" onClick={() => setTime(slot)} aria-pressed={time === slot} className={`rounded-xl border py-2.5 text-xs font-medium ${time === slot ? "border-[#385445] bg-[#edf2eb] text-[#385445]" : "border-[#e7e9e3] text-[#59625a] hover:border-[#9eae9e]"}`}>{slot}</button>)}</div></div>
      <fieldset className="mt-6"><legend className="mb-2 text-sm font-semibold">Appointment location</legend><div className="grid gap-2 sm:grid-cols-2"><label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs ${location === "studio" ? "border-[#708573] bg-[#f5f7f3]" : "border-[#e7e9e3]"}`}><input type="radio" name="location" checked={location === "studio"} onChange={() => setLocation("studio")} className="mt-0.5 accent-[#385445]"/><span><b className="block">Walsall WS2 area</b><span className="mt-1 block text-[#858b82]">Exact address to be confirmed</span></span></label><label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs ${location === "home" ? "border-[#708573] bg-[#f5f7f3]" : "border-[#e7e9e3]"}`}><input type="radio" name="location" checked={location === "home"} onChange={() => setLocation("home")} className="mt-0.5 accent-[#385445]"/><span><b className="block">Home service</b><span className="mt-1 block text-[#858b82]">Travel fee not included</span></span></label></div></fieldset>
      {location === "home" && <label className="field-label mt-3 block">Requested service address<input required autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Enter the address for this demo request" /></label>}
      <div className="mt-6 border-t border-[#ebede7] pt-5"><h4 className="mb-3 text-sm font-semibold">Your details</h4><div className="grid gap-3 sm:grid-cols-2"><label className="field-label">Your name<input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex Morgan" /></label><label className="field-label">Email address<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label></div><label className="field-label mt-3 block">Phone number <span className="font-normal text-[#9da29a]">Optional</span><input type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" /></label><label className="field-label mt-3 block">Anything Zeina should know? <span className="font-normal text-[#9da29a]">Optional</span><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Hair length, inspiration, or a question…" /></label></div>
      <div className="mt-5 border-t border-[#ebede7] pt-4"><p className="text-sm font-semibold">Appointment updates</p><label className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#626b62]"><input type="checkbox" checked={notifyEmail} onChange={(event) => setNotifyEmail(event.target.checked)} className="mt-1 accent-[#385445]"/><span>Email me about confirmation, changes, or cancellation.</span></label><label className="mt-2 flex items-start gap-2 text-xs leading-5 text-[#626b62]"><input type="checkbox" checked={notifySms} disabled={!phone.trim()} onChange={(event) => setNotifySms(event.target.checked)} className="mt-1 accent-[#385445]"/><span>Text me appointment updates at the phone number above. I agree to receive transactional SMS about this request. Carrier charges may apply.</span></label></div>
      {submitMessage && <p role="alert" className="mt-4 rounded-xl bg-[#fff4ed] p-3 text-sm text-[#8a4538]">{submitMessage}</p>}
      <div className="mt-5 flex items-center justify-between rounded-2xl bg-[#f7f8f5] px-4 py-3.5"><div><p className="text-xs text-[#92978f]">{service.name} · {size}{selectedDay ? ` · ${dateLabel}` : ""}{time ? ` · ${time}` : ""}</p><p className="mt-1 text-sm font-medium text-[#39473d]">Estimate · deposit stated as {money(10)}</p></div><p className="text-xl font-semibold text-[#253a30]">{money(price)}</p></div><button type="submit" disabled={!canSubmit || submitting} className="mt-4 w-full rounded-full bg-[#2d4437] px-6 py-4 text-sm font-semibold text-white hover:bg-[#21362a] disabled:cursor-not-allowed disabled:bg-[#aab5ab]">{submitting ? "Sending request…" : "Send appointment request"}</button><p className="mt-3 text-center text-[11px] leading-5 text-[#9a9e97]">No payment is collected when you send this request. Zeina will confirm the appointment and deposit details.</p>
    </form>}</div></div></section>
    <footer className="border-t border-[#e1e4dc] bg-white px-5 py-8"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 text-xs text-[#92978f]"><span>© {new Date().getFullYear()} ZEINA BRAIDS · Walsall WS2</span><span>Business contact and final terms to confirm</span><a className="font-medium text-[#586b5c] underline underline-offset-4" href="/admin">Demo admin</a></div></footer>
  </main>;
}
