export type NotificationChannel = "email" | "sms";
export type NotificationResult = {
  deliveryStatus: "sent" | "failed";
  providerReference: string | null;
  errorMessage: string | null;
};

async function sendEmail(recipient: string, subject: string, message: string): Promise<NotificationResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!apiKey || !from) return { deliveryStatus: "failed", providerReference: null, errorMessage: "Email provider is not configured." };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [recipient], subject, text: message }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return { deliveryStatus: "failed", providerReference: null, errorMessage: "Email provider could not accept the message." };
    const result = await response.json() as { id?: string };
    return { deliveryStatus: "sent", providerReference: result.id ?? null, errorMessage: null };
  } catch {
    return { deliveryStatus: "failed", providerReference: null, errorMessage: "Email provider could not be reached." };
  }
}

async function sendSms(recipient: string, message: string): Promise<NotificationResult> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!accountSid || !authToken || !from) return { deliveryStatus: "failed", providerReference: null, errorMessage: "SMS provider is not configured." };
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: recipient, From: from, Body: message }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return { deliveryStatus: "failed", providerReference: null, errorMessage: "SMS provider could not accept the message." };
    const result = await response.json() as { sid?: string };
    return { deliveryStatus: "sent", providerReference: result.sid ?? null, errorMessage: null };
  } catch {
    return { deliveryStatus: "failed", providerReference: null, errorMessage: "SMS provider could not be reached." };
  }
}

export function sendBookingMessage(channel: NotificationChannel, recipient: string, subject: string, message: string) {
  return channel === "email" ? sendEmail(recipient, subject, message) : sendSms(recipient, message);
}

export function bookingStatusCopy(booking: {
  service: string;
  preferred_date: string;
  preferred_time: string;
}, status: "confirmed" | "declined" | "cancelled") {
  const date = new Date(`${booking.preferred_date}T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const state = status === "confirmed" ? "confirmed" : status === "declined" ? "could not be accepted" : "cancelled";
  const subject = `Braids by Zeina appointment ${state}`;
  const message = status === "confirmed"
    ? `Your ${booking.service} appointment request for ${date} at ${booking.preferred_time.slice(0, 5)} has been confirmed. Zeina will share the appointment address and deposit instructions separately.`
    : `Your ${booking.service} appointment request for ${date} at ${booking.preferred_time.slice(0, 5)} ${status === "declined" ? "could not be accepted" : "has been cancelled"}. Please contact Zeina if you need help with another date.`;
  return { subject, message };
}

export function reminderCopy(booking: { service: string; preferred_date: string; preferred_time: string }) {
  const date = new Date(`${booking.preferred_date}T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long",
  });
  return {
    subject: "Braids by Zeina appointment reminder",
    message: `Reminder: your ${booking.service} appointment with Braids by Zeina is tomorrow, ${date}, at ${booking.preferred_time.slice(0, 5)}. Zeina will share any location details separately.`,
  };
}
