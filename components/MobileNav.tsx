"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Cloud, History, LayoutDashboard, MapPin, Play } from "lucide-react";
import TriggerPasswordModal from "./TriggerPasswordModal";

export default function MobileNav() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isRegion = pathname.startsWith("/wilayah");
  const isHistori = pathname.startsWith("/histori");

  const [pwOpen, setPwOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  function handleReadCloud() {
    window.dispatchEvent(new CustomEvent("ifp:read-cloud"));
  }

  async function handleTriggerAll(password: string) {
    setPwOpen(false);
    setBusy(true);
    try {
      const res = await fetch("/api/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region: "all", mode: "cloud", password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Trigger gagal");
      setToast(data.message || "Trigger semua wilayah dikirim ke Cloud.");
      setTimeout(() => setToast(""), 5000);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Gagal menjalankan trigger");
      setTimeout(() => setToast(""), 5000);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {toast && (
        <div className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-md rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-center text-xs font-semibold text-blue-900 shadow-md">
          {toast}
        </div>
      )}

      <nav
        aria-label="Navigasi Utama"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/95 backdrop-blur-sm"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          <Link
            href="/"
            aria-label="Dashboard"
            title="Dashboard"
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
              isHome ? "text-slate-900" : "text-slate-600"
            }`}
          >
            <LayoutDashboard className={`h-5 w-5 ${isHome ? "text-blue-600" : ""}`} />
            <span>Home</span>
          </Link>

          <Link
            href="/wilayah/kab_mojokerto"
            aria-label="Wilayah"
            title="Wilayah"
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
              isRegion ? "text-slate-900" : "text-slate-600"
            }`}
          >
            <MapPin className={`h-5 w-5 ${isRegion ? "text-blue-600" : ""}`} />
            <span>Wilayah</span>
          </Link>

          <Link
            href="/histori"
            aria-label="Histori"
            title="Histori"
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
              isHistori ? "text-slate-900" : "text-slate-600"
            }`}
          >
            <History className={`h-5 w-5 ${isHistori ? "text-blue-600" : ""}`} />
            <span>Histori</span>
          </Link>

          <button
            type="button"
            onClick={handleReadCloud}
            aria-label="Baca Cloud"
            title="Baca Cloud"
            className="flex min-h-[54px] items-center justify-center text-slate-700 active:bg-slate-100 hover:text-blue-600"
          >
            <Cloud className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setPwOpen(true)}
            disabled={busy}
            aria-label="Trigger Cloud Semua"
            title="Trigger Cloud Semua"
            className="flex min-h-[54px] items-center justify-center text-slate-900 active:bg-slate-100 hover:text-blue-600 disabled:opacity-50"
          >
            <Play className={`h-5 w-5 ${busy ? "animate-pulse text-blue-600" : ""}`} />
          </button>
        </div>
      </nav>

      <TriggerPasswordModal
        open={pwOpen}
        title="Masukkan password untuk menjalankan Trigger Cloud Semua Wilayah:"
        onClose={() => setPwOpen(false)}
        onConfirm={handleTriggerAll}
      />
    </>
  );
}
