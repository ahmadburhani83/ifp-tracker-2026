import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import MobileNav from "@/components/MobileNav";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "IFP Smartboard Tracker 2026 — Jawa Timur",
  description:
    "Pemantauan pengiriman Interactive Flat Panel (IFP) Smartboard tahun 2026 untuk Mojokerto, Jombang, Lamongan, Sidoarjo, Surabaya, dan Bojonegoro.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body
        className={`${inter.className} min-h-screen bg-slate-50 pb-16 text-slate-900 antialiased md:pb-0`}
      >
        {children}
        <MobileNav />
      </body>
    </html>
  );
}
