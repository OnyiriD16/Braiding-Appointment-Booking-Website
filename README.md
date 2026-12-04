# Braiding-Appointment-Booking-Website

Mobile-friendly booking website for Braids by Zeina, with a private admin page for weekly availability and customer appointment requests.

## Run locally

1. Install Node.js.
2. Copy `.env.example` to `.env.local` and enter the Supabase project URL and publishable key.
3. Run `npm install`, then `npm run dev`.
4. Open `http://localhost:3000` for the customer site or `/admin` for the private admin page.

Keep `.env.local` out of Git. The admin page is restricted by Supabase Auth and row-level security to `daniel.onyiri@outlook.com`.

## Supabase

Apply the SQL migrations in `supabase/migrations` to the Booking Platform project. The customer form saves pending appointment requests; the admin can review the submitted service, preferred date and time, contact information, requested hair colour, location and notes, then update the request status.

Requests are not confirmed appointments. Customers do not see other customers' details, and no online payments are collected. Add the business's own payment connection only after it is set up by Braids by Zeina.
