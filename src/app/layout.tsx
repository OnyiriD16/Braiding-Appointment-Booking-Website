import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Zeina Braids | Braiding in Walsall",
  description: "Explore Zeina Braids styles and request a demo appointment. Prices and booking rules are subject to confirmation.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
