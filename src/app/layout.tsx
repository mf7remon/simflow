import type { Metadata } from "next";
import "./globals.css";
import "./customer-dashboard.css";
import "./operator-dashboard.css";

export const metadata: Metadata = {
  title: "SIMFlow | Telecom Subscriber & Billing",
  description:
    "A telecom subscriber management and charging sandbox with virtual SIMs, prepaid packages and usage analytics.",
  applicationName: "SIMFlow",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}