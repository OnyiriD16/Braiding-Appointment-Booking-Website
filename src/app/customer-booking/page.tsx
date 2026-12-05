import CustomerBooking from "./customer-booking";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function CustomerBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; payment?: string }>;
}) {
  const { token = "", payment = "" } = await searchParams;
  return <CustomerBooking token={token} paymentReturn={payment} />;
}
