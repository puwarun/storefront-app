import type { Metadata } from "next";
import "@fontsource-variable/anuphan";
import "./globals.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ร้านค้า" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
