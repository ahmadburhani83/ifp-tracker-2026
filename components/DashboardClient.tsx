"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  MapPin,
  Play,
  RefreshCw,
  Truck,
} from "lucide-react";
import TriggerPasswordModal from "./TriggerPasswordModal";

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
  partialSchools?: number;
  partialMissingUnits?: number;
  lastUpdated: string | null;
}

interface DateBucketStat {
  activeSchools: number;
  deliveredSchools: number;
  inProgressSchools: number;
  partialSchools?: number;
  partialMissingUnits?: number;
  totalResi: number;
  deliveredUnits: number;
  inProgressUnits: number;
}

const CACHE_KEY = "ifp_cache_stats_v2";

export default function DashboardClient() {
  const [regions, setRegions] = useState<RegionStat[]>([]);
  const [dates, setDates] = useState<string[]>([]);
  const [byDate, setByDate] = useState<Record<string, Record<string, DateBucketStat>>>({});
  const [cardDates, setCardDates] = useState<Record<string, string>>({});

  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<"cache" | "cloud" | "none">("none");
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [triggeringSlug, setTriggeringSlug] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string>("");

  const [pendingTrigger, setPendingTrigger] = useState<{
    slug: string;
    name: string;
  } | null>(null);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/stats", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat statistik");
      const nextRegions = data.regions || [];
      const nextDates = data.dates || [];
      const nextByDate = data.byDate || {};
      const nextCloud = Boolean(data.cloudTriggerEnabled);
      const nowStr = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      setRegions(nextRegions);
      setDates(nextDates);
      setByDate(nextByDate);
      setCloudEnabled(nextCloud);
      setDataSource("cloud");
      setLastSyncTime(nowStr);

      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            regions: nextRegions,
            dates: nextDates,
            byDate: nextByDate,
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
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.regions) && parsed.regions.length > 0) {
          setRegions(parsed.regions);
          setDates(parsed.dates || []);
          setByDate(parsed.byDate || {});
          setCloudEnabled(Boolean(parsed.cloudTriggerEnabled));
          setDataSource("cache");
          setLastSyncTime(parsed.savedAt || "");
          setLoading(false);
        }
      }
    } catch {
      // Ignore corrupt cache
    }
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    const onReadCloud = () => fetchStats();
    window.addEventListener("ifp:read-cloud", onReadCloud);
    return () => window.removeEventListener("ifp:read-cloud", onReadCloud);
  }, [fetchStats]);

  async function runChunkedTrigger(slug: string, name: string, password: string) {
    setTriggeringSlug(slug);
    setError(null);

    let wakeLock: { release?: () => Promise<void> } | null = null;
    try {
      if ("wakeLock" in navigator) {
        wakeLock = await (
          navigator as Navigator & {
            wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
          }
        ).wakeLock.request("screen");
      }
    } catch {
      // Ignore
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
          body: JSON.stringify({ region: slug, mode: "chunk", cursor, password }),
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

  async function runCloudTrigger(region: string, password: string) {
    setTriggeringSlug(region);
    setError(null);
    try {
      const res = await fetch("/api/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region, mode: "cloud", password }),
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
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
      <header className="mb-5 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Monitoring IFP Smartboard 2026
          </h1>
          {dataSource !== "none" && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-800">
              <span
                className={`h-2 w-2 rounded-full ${
                  dataSource === "cloud" ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {dataSource === "cloud" ? "Cloud Supabase" : "Cache Lokal"}
              {lastSyncTime ? ` · ${lastSyncTime}` : ""}
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-700 sm:text-sm">
          8 Kabupaten/Kota Jawa Timur (Khusus Kemendikbud) · Sekolah{" "}
          <span className="font-semibold text-green-700">DELIVERED</span> tetap tampil &amp;
          otomatis dilewati saat re-tracking
        </p>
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
          <div className="text-xs font-medium text-slate-700">Total NPSN</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {totals.totalSchools.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-700">Sekolah Aktif</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {totals.activeSchools.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50/50 p-3.5">
          <div className="text-xs font-medium text-green-800">Sudah DELIVERED</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-green-800">
            {totals.deliveredSchools.toLocaleString("id-ID")}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-green-800">
            {totals.deliveredUnits.toLocaleString("id-ID")} unit
          </div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5">
          <div className="text-xs font-medium text-blue-800">Dalam Proses</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-blue-800">
            {totals.inProgressSchools.toLocaleString("id-ID")}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-blue-800">
            {totals.inProgressUnits.toLocaleString("id-ID")} unit
          </div>
        </div>
        <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-3.5 sm:col-span-1">
          <div className="text-xs font-medium text-slate-700">Total Unit IFP</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {totals.totalResi.toLocaleString("id-ID")}
          </div>
          <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-700">
            {totals.deliveredUnits.toLocaleString("id-ID")} terkirim ·{" "}
            {totals.inProgressUnits.toLocaleString("id-ID")} proses
          </div>
        </div>
      </section>

      {/* Region Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {regions.map((r) => {
          const selectedDate = cardDates[r.slug] || "ALL";
          const bucket = selectedDate !== "ALL" ? byDate[selectedDate]?.[r.slug] : null;

          const activeCount = selectedDate === "ALL" ? r.activeSchools : bucket?.activeSchools ?? 0;
          const delivCount = selectedDate === "ALL" ? r.deliveredSchools : bucket?.deliveredSchools ?? 0;
          const procCount = selectedDate === "ALL" ? r.inProgressSchools : bucket?.inProgressSchools ?? 0;
          const totalUnit = selectedDate === "ALL" ? r.totalResi : bucket?.totalResi ?? 0;
          const delivUnit = selectedDate === "ALL" ? r.deliveredUnits : bucket?.deliveredUnits ?? 0;
          const procUnit = selectedDate === "ALL" ? r.inProgressUnits : bucket?.inProgressUnits ?? 0;
          const partialCount = selectedDate === "ALL" ? r.partialSchools ?? 0 : bucket?.partialSchools ?? 0;
          const partialMissing =
            selectedDate === "ALL" ? r.partialMissingUnits ?? 0 : bucket?.partialMissingUnits ?? 0;

          const pct = activeCount > 0 ? Math.round((delivCount / activeCount) * 100) : 0;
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
                    <p className="text-xs font-medium tabular-nums text-slate-700">
                      {r.totalSchools.toLocaleString("id-ID")} NPSN ·{" "}
                      {r.pendingCheckSchools.toLocaleString("id-ID")} dicek ulang
                    </p>
                  </div>
                  <Link
                    href={`/wilayah/${r.slug}`}
                    className="inline-flex items-center rounded-md border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50"
                    aria-label={`Buka ${r.name}`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>

                {/* Filter Tanggal per Kartu Kabupaten */}
                <div className="relative mt-3">
                  <Calendar className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-600" />
                  <select
                    value={selectedDate}
                    onChange={(e) =>
                      setCardDates((prev) => ({ ...prev, [r.slug]: e.target.value }))
                    }
                    aria-label={`Filter tanggal ${r.name}`}
                    className="min-h-[36px] w-full rounded-md border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-2 text-xs font-medium text-slate-800 focus:border-slate-500 focus:outline-none"
                  >
                    <option value="ALL">Semua Tanggal</option>
                    {dates.map((d) => (
                      <option key={d} value={d}>
                        {d} ({byDate[d]?.[r.slug]?.activeSchools ?? 0} sekolah)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-slate-50 px-2 py-2">
                    <div className="text-[11px] font-medium text-slate-700">Aktif</div>
                    <div className="text-sm font-bold tabular-nums text-slate-900">
                      {activeCount}
                    </div>
                    <div className="text-[10px] font-semibold tabular-nums text-slate-700">
                      {totalUnit.toLocaleString("id-ID")} unit
                    </div>
                  </div>
                  <div className="rounded bg-green-50 px-2 py-2">
                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-green-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Delivered
                    </div>
                    <div className="text-sm font-bold tabular-nums text-green-800">
                      {delivCount}
                    </div>
                    <div className="text-[10px] font-semibold tabular-nums text-green-800">
                      {delivUnit.toLocaleString("id-ID")} unit
                    </div>
                  </div>
                  <div className="rounded bg-blue-50 px-2 py-2">
                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800">
                      <Truck className="h-3 w-3" />
                      Proses
                    </div>
                    <div className="text-sm font-bold tabular-nums text-blue-800">
                      {procCount}
                    </div>
                    <div className="text-[10px] font-semibold tabular-nums text-blue-800">
                      {procUnit.toLocaleString("id-ID")} unit
                    </div>
                  </div>
                </div>

                {partialCount > 0 && (
                  <Link
                    href={`/wilayah/${r.slug}?tab=partial`}
                    className="mt-2 flex items-center justify-between rounded bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <span>DELIVERED (kurang {partialMissing.toLocaleString("id-ID")} unit)</span>
                    <span className="tabular-nums">{partialCount} sekolah</span>
                  </Link>
                )}

                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[11px] font-medium text-slate-700">
                    <span>Progres Terkirim</span>
                    <span className="font-bold tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-green-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Icon-only action buttons: Detail & Peta + Trigger */}
              <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                <Link
                  href={`/wilayah/${r.slug}`}
                  aria-label={`Detail & Peta ${r.name}`}
                  title={`Detail & Peta ${r.name}`}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 active:bg-slate-100 hover:bg-slate-50"
                >
                  <MapPin className="h-4 w-4" />
                </Link>
                <button
                  onClick={() => setPendingTrigger({ slug: r.slug, name: r.shortName })}
                  disabled={triggeringSlug !== null}
                  aria-label={`Trigger Update ${r.name}`}
                  title={`Trigger Update ${r.name}`}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-lg bg-blue-600 text-white active:bg-blue-700 hover:bg-blue-700 disabled:opacity-50"
                >
                  {isBusy ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs font-medium text-slate-700">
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

      <TriggerPasswordModal
        open={pendingTrigger !== null}
        title={
          pendingTrigger
            ? `Masukkan password untuk menjalankan Trigger Update ${pendingTrigger.name}:`
            : ""
        }
        onClose={() => setPendingTrigger(null)}
        onConfirm={(password) => {
          const target = pendingTrigger;
          setPendingTrigger(null);
          if (!target) return;
          if (cloudEnabled) {
            runCloudTrigger(target.slug, password);
          } else {
            runChunkedTrigger(target.slug, target.name, password);
          }
        }}
      />
    </div>
  );
}
