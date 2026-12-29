import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Zeina Braids | Braiding in Walsall",
  description: "Explore Braids by Zeina styles and request an appointment in Walsall.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
