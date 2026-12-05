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

## Customer email and SMS

The booking form requires an email address for the customer's private booking link. A phone number is optional unless the customer opts into SMS. SMS consent and the selected email/SMS preferences are saved with the request. Phone numbers entered as UK mobiles (`07…`) are stored in international format for Twilio; other countries should use `+` and the country code. WhatsApp is collected as contact information only; this site does not send WhatsApp messages.

Status messages are sent when the admin confirms, declines or cancels a request. A reminder is attempted the day before a confirmed appointment. Delivery history is visible in the admin page. Email requires `RESEND_API_KEY` and a verified `NOTIFICATION_FROM_EMAIL`; SMS requires `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER`. Add these as private Vercel environment variables (or in the ignored local `.env.local` for local development). Never commit or paste provider secrets into source files or chat. Without the matching provider settings, the site records a failed attempt and does not deliver the message.
