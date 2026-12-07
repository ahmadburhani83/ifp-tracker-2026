"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, LayoutDashboard, MapPin } from "lucide-react";

export default function MobileNav() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isRegion = pathname.startsWith("/wilayah");
  const isHistori = pathname.startsWith("/histori");

  return (
    <nav
      aria-label="Navigasi Mobile"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/95 backdrop-blur-sm md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-3">
        <Link
          href="/"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
            isHome ? "text-slate-900" : "text-slate-500"
          }`}
        >
          <LayoutDashboard className={`h-5 w-5 ${isHome ? "text-blue-600" : ""}`} />
          <span>Dashboard</span>
        </Link>
        <Link
          href="/wilayah/kab_mojokerto"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
            isRegion ? "text-slate-900" : "text-slate-500"
          }`}
        >
          <MapPin className={`h-5 w-5 ${isRegion ? "text-blue-600" : ""}`} />
          <span>Wilayah</span>
        </Link>
        <Link
          href="/histori"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
            isHistori ? "text-slate-900" : "text-slate-500"
          }`}
        >
          <History className={`h-5 w-5 ${isHistori ? "text-blue-600" : ""}`} />
          <span>Histori</span>
        </Link>
      </div>
    </nav>
  );
}
