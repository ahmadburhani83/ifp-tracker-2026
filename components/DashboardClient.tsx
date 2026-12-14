"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Cloud,
  History,
  MapPin,
  RefreshCw,
  Truck,
} from "lucide-react";

export interface RegionStat {
  slug: string;
  name: string;
  shortName: string;
  totalSchools: number;
  activeSchools: number;
  deliveredSchools: number;
  inProgressSchools: number;
  pendingCheckSchools: number;
  totalResi: number;
  deliveredUnits: number;
  inProgressUnits: number;
  lastUpdated: string | null;
}

const CACHE_KEY = "ifp_cache_stats_v1";

export default function DashboardClient() {
  const [regions, setRegions] = useState<RegionStat[]>([]);
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<"cache" | "cloud" | "none">("none");
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [triggeringSlug, setTriggeringSlug] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string>("");

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/stats", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat statistik");
      const nextRegions = data.regions || [];
      const nextCloud = Boolean(data.cloudTriggerEnabled);
      const nowStr = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      setRegions(nextRegions);
      setCloudEnabled(nextCloud);
      setDataSource("cloud");
      setLastSyncTime(nowStr);

      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            regions: nextRegions,
            cloudTriggerEnabled: nextCloud,
            savedAt: nowStr,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 1. Browser baca cache lokal terlebih dahulu (instan)
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.regions) && parsed.regions.length > 0) {
          setRegions(parsed.regions);
          setCloudEnabled(Boolean(parsed.cloudTriggerEnabled));
          setDataSource("cache");
          setLastSyncTime(parsed.savedAt || "");
          setLoading(false);
        }
      }
    } catch {
      // Ignore corrupt cache
    }
    // 2. Sinkron otomatis ke cloud di latar belakang
    fetchStats();
  }, [fetchStats]);

  async function runChunkedTrigger(slug: string, name: string) {
    setTriggeringSlug(slug);
    setError(null);

    let wakeLock: { release?: () => Promise<void> } | null = null;
    try {
      if ("wakeLock" in navigator) {
        wakeLock = await (navigator as Navigator & { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
      }
    } catch {
      // Ignore if wakeLock is unsupported
    }

    try {
      let cursor = 0;
      let done = false;
      let totalFound = 0;
      let totalNewDeliv = 0;

      while (!done) {
        setProgressText(
          `${name}: mengecek batch dari posisi ${cursor.toLocaleString("id-ID")} (NPSN DELIVERED otomatis dilewati)...`
        );
        const res = await fetch("/api/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ region: slug, mode: "chunk", cursor }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Trigger gagal");

        done = Boolean(data.done);
        cursor = Number(data.nextCursor ?? 0);
        totalFound += Number(data.foundInChunk ?? 0);
        totalNewDeliv += Number(data.newlyDelivered ?? 0);

        setProgressText(
          `${name}: ${Math.min(cursor, data.totalPending)}/${data.totalPending} NPSN sisa dicek · ${totalFound} resi ditemukan · ${totalNewDeliv} baru DELIVERED`
        );
      }

      await fetchStats();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menjalankan trigger");
    } finally {
      if (wakeLock?.release) {
        try {
          await wakeLock.release();
        } catch {
          // ignore
        }
      }
      setTriggeringSlug(null);
    }
  }

  async function runCloudTrigger(region: string) {
    setTriggeringSlug(region);
    setError(null);
    try {
      const res = await fetch("/api/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region, mode: "cloud" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cloud trigger gagal");
      setProgressText(data.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengirim cloud trigger");
    } finally {
      setTriggeringSlug(null);
    }
  }

  const totals = regions.reduce(
    (acc, r) => ({
      totalSchools: acc.totalSchools + r.totalSchools,
      activeSchools: acc.activeSchools + r.activeSchools,
      deliveredSchools: acc.deliveredSchools + r.deliveredSchools,
      inProgressSchools: acc.inProgressSchools + r.inProgressSchools,
      pendingCheckSchools: acc.pendingCheckSchools + r.pendingCheckSchools,
      totalResi: acc.totalResi + r.totalResi,
      deliveredUnits: acc.deliveredUnits + r.deliveredUnits,
      inProgressUnits: acc.inProgressUnits + r.inProgressUnits,
    }),
    {
      totalSchools: 0,
      activeSchools: 0,
      deliveredSchools: 0,
      inProgressSchools: 0,
      pendingCheckSchools: 0,
      totalResi: 0,
      deliveredUnits: 0,
      inProgressUnits: 0,
    }
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Monitoring Pengiriman IFP Smartboard 2026
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Data SarTrans &amp; Kemendikdasmen · 7 Kabupaten/Kota Jawa Timur (Khusus Kemendikbud) · Sekolah{" "}
            <span className="font-semibold text-green-700">DELIVERED</span> tetap tampil &amp;
            otomatis dilewati saat re-tracking
          </p>
          {dataSource !== "none" && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              <span
                className={`h-2 w-2 rounded-full ${
                  dataSource === "cloud" ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {dataSource === "cloud" ? "Data Cloud Supabase" : "Cache Lokal Browser"}
              {lastSyncTime ? ` · ${lastSyncTime}` : ""}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Link
            href="/histori"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 active:bg-slate-100 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" />
            Histori
          </Link>
          <button
            onClick={fetchStats}
            disabled={loading || triggeringSlug !== null}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 active:bg-slate-100 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Memuat..." : "Baca Cloud"}
          </button>
          {cloudEnabled && (
            <button
              onClick={() => runCloudTrigger("all")}
              disabled={triggeringSlug !== null}
              className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white active:bg-slate-800 hover:bg-slate-800 disabled:opacity-50 sm:col-span-1"
            >
              <Cloud className="h-4 w-4" />
              Trigger Cloud Semua
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="mb-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {progressText && (
        <div className="mb-5 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {progressText}
        </div>
      )}

      {/* KPI Summary */}
      <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-500">Total NPSN</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {totals.totalSchools.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-500">Sekolah Aktif</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {totals.activeSchools.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50/50 p-3.5">
          <div className="text-xs font-medium text-green-700">Sudah DELIVERED</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-green-700">
            {totals.deliveredSchools.toLocaleString("id-ID")}
          </div>
          <div className="mt-0.5 text-[11px] font-medium tabular-nums text-green-700/80">
            {totals.deliveredUnits.toLocaleString("id-ID")} unit
          </div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5">
          <div className="text-xs font-medium text-blue-700">Dalam Proses</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-blue-700">
            {totals.inProgressSchools.toLocaleString("id-ID")}
          </div>
          <div className="mt-0.5 text-[11px] font-medium tabular-nums text-blue-700/80">
            {totals.inProgressUnits.toLocaleString("id-ID")} unit
          </div>
        </div>
        <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-3.5 sm:col-span-1">
          <div className="text-xs font-medium text-slate-500">Total Unit IFP</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {totals.totalResi.toLocaleString("id-ID")}
          </div>
          <div className="mt-0.5 text-[11px] tabular-nums text-slate-500">
            {totals.deliveredUnits.toLocaleString("id-ID")} terkirim · {totals.inProgressUnits.toLocaleString("id-ID")} proses
          </div>
        </div>
      </section>

      {/* Region Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {regions.map((r) => {
          const pct =
            r.activeSchools > 0
              ? Math.round((r.deliveredSchools / r.activeSchools) * 100)
              : 0;
          const isBusy = triggeringSlug === r.slug;

          return (
            <div
              key={r.slug}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/wilayah/${r.slug}`}
                      className="text-base font-bold text-slate-900 hover:text-blue-600"
                    >
                      {r.name}
                    </Link>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {r.totalSchools.toLocaleString("id-ID")} NPSN terdaftar ·{" "}
                      {r.pendingCheckSchools.toLocaleString("id-ID")} dicek ulang
                    </p>
                  </div>
                  <Link
                    href={`/wilayah/${r.slug}`}
                    className="inline-flex items-center rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    aria-label={`Buka ${r.name}`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-slate-50 px-2 py-2">
                    <div className="text-[11px] text-slate-500">Aktif</div>
                    <div className="text-sm font-bold tabular-nums text-slate-900">
                      {r.activeSchools}
                    </div>
                    <div className="text-[10px] font-medium tabular-nums text-slate-500">
                      {r.totalResi.toLocaleString("id-ID")} unit
                    </div>
                  </div>
                  <div className="rounded bg-green-50 px-2 py-2">
                    <div className="inline-flex items-center gap-1 text-[11px] text-green-700">
                      <CheckCircle2 className="h-3 w-3" />
                      Delivered
                    </div>
                    <div className="text-sm font-bold tabular-nums text-green-700">
                      {r.deliveredSchools}
                    </div>
                    <div className="text-[10px] font-medium tabular-nums text-green-700/80">
                      {r.deliveredUnits.toLocaleString("id-ID")} unit
                    </div>
                  </div>
                  <div className="rounded bg-blue-50 px-2 py-2">
                    <div className="inline-flex items-center gap-1 text-[11px] text-blue-700">
                      <Truck className="h-3 w-3" />
                      Proses
                    </div>
                    <div className="text-sm font-bold tabular-nums text-blue-700">
                      {r.inProgressSchools}
                    </div>
                    <div className="text-[10px] font-medium tabular-nums text-blue-700/80">
                      {r.inProgressUnits.toLocaleString("id-ID")} unit
                    </div>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                    <span>Progres Terkirim</span>
                    <span className="font-semibold tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-green-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                <Link
                  href={`/wilayah/${r.slug}`}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 active:bg-slate-100 hover:bg-slate-50"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Detail &amp; Peta
                </Link>
                <button
                  onClick={() =>
                    cloudEnabled
                      ? runCloudTrigger(r.slug)
                      : runChunkedTrigger(r.slug, r.shortName)
                  }
                  disabled={triggeringSlug !== null}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white active:bg-blue-700 hover:bg-blue-700 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`} />
                  {isBusy ? "Proses..." : "Trigger Update"}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500">
        <div>IFP Smartboard Tracker · Jawa Timur 2026</div>
        <div className="flex gap-4">
          <Link href="/privacy" className="hover:underline">
            Kebijakan Privasi
          </Link>
          <Link href="/terms" className="hover:underline">
            Syarat &amp; Ketentuan
          </Link>
          <Link href="/delete-account" className="hover:underline">
            Hapus Data
          </Link>
        </div>
      </footer>
    </div>
  );
}
