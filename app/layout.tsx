import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "IFP Smartboard Tracker 2026 — Jawa Timur",
  description:
    "Pemantauan pengiriman Interactive Flat Panel (IFP) Smartboard tahun 2026 untuk Mojokerto, Jombang, Lamongan, Sidoarjo, Surabaya, dan Bojonegoro.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className={`${inter.className} min-h-screen bg-slate-50 text-slate-900 antialiased`}>
        {children}
      </body>
    </html>
  );
}
