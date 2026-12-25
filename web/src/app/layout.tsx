import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LinkPulse — URL Shortener & Click Analytics",
  description:
    "Fast Redis-cached URL shortener, QR codes, Link-in-Bio pages, and real-time click analytics.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
