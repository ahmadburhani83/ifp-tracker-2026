"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Download,
  ExternalLink,
  History,
  List,
  Map as MapIcon,
  Play,
  RefreshCw,
  Search,
} from "lucide-react";
import { REGIONS, RegionDef } from "@/lib/regions";
import RegionMap, { SchoolRow } from "./RegionMap";
import ShipmentHistoryModal from "./ShipmentHistoryModal";
import TriggerPasswordModal from "./TriggerPasswordModal";

interface Props {
  region: RegionDef;
  initialSchools: SchoolRow[];
  configured: boolean;
  githubEnabled: boolean;
}

type StatusTab = "active" | "delivered" | "partial" | "transit" | "all";

function isPartialDelivered(s: SchoolRow): boolean {
  return (
    !s.is_delivered &&
    s.has_shipment &&
    (s.status_terakhir || "").toUpperCase().startsWith("DELIVERED")
  );
}

interface RegionJob {
  id: string;
  region_slug: string;
  status: string;
  message: string;
  started_at: string;
  finished_at: string | null;
}

interface RegionChange {
  id: string;
  npsn: string;
  nama_sekolah: string;
  kecamatan: string;
  change_type: string;
  jumlah_unit: number;
  old_status: string;
  new_status: string;
  new_lokasi: string;
  created_at: string;
}

export default function RegionClient({
  region,
  initialSchools,
  configured,
  githubEnabled,
}: Props) {
  const cacheKey = `ifp_cache_region_${region.slug}_v1`;

  const [schools, setSchools] = useState<SchoolRow[]>(initialSchools);
  const [dataSource, setDataSource] = useState<"cache" | "cloud">(
    initialSchools.length > 0 ? "cloud" : "cache"
  );
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [syncingCloud, setSyncingCloud] = useState(false);

  const [lastJob, setLastJob] = useState<RegionJob | null>(null);
  const [recentChanges, setRecentChanges] = useState<RegionChange[]>([]);
  const [showChanges, setShowChanges] = useState(false);

  const [tab, setTab] = useState<StatusTab>(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t && ["active", "delivered", "partial", "transit", "all"].includes(t)) return t as StatusTab;
    }
    return "active";
  });
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [kecFilter, setKecFilter] = useState<string>("ALL");
  const [bentukFilter, setBentukFilter] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const d = new URLSearchParams(window.location.search).get("date");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    }
    return "ALL";
  });
  const [query, setQuery] = useState<string>("");

  const [running, setRunning] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<{ npsn: string; nama: string } | null>(null);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");

  const fetchRegionHistory = useCallback(async () => {
    if (!configured) return;
    try {
      const res = await fetch(`/api/changes?region=${region.slug}&limit=15`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.jobs) && data.jobs.length > 0) {
        setLastJob(data.jobs[0]);
      }
      if (Array.isArray(data.changes)) {
        setRecentChanges(data.changes);
      }
    } catch {
      // Non-fatal
    }
  }, [configured, region.slug]);

  const fetchFromCloud = useCallback(async () => {
    if (!configured) return;
    setSyncingCloud(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/schools?region=${region.slug}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membaca data cloud");
      const rows: SchoolRow[] = data.schools || [];
      const nowStr = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setSchools(rows);
      setDataSource("cloud");
      setLastSyncTime(nowStr);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ schools: rows, savedAt: nowStr }));
      } catch {
        // Ignore storage quota errors
      }
      fetchRegionHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membaca cloud");
    } finally {
      setSyncingCloud(false);
    }
  }, [configured, region.slug, cacheKey, fetchRegionHistory]);

  useEffect(() => {
    fetchRegionHistory();
  }, [fetchRegionHistory]);

  useEffect(() => {
    const onReadCloud = () => fetchFromCloud();
    window.addEventListener("ifp:read-cloud", onReadCloud);
    return () => window.removeEventListener("ifp:read-cloud", onReadCloud);
  }, [fetchFromCloud]);

  useEffect(() => {
    // 1. Browser baca cache lokal dulu jika tersedia
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.schools) && parsed.schools.length > 0) {
          setSchools(parsed.schools);
          setDataSource("cache");
          setLastSyncTime(parsed.savedAt || "");
        }
      }
    } catch {
      // Ignore corrupt cache
    }
    // 2. Simpan initialSchools jika ada, atau sinkron cloud
    if (initialSchools.length > 0) {
      const nowStr = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setSchools(initialSchools);
      setDataSource("cloud");
      setLastSyncTime(nowStr);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ schools: initialSchools, savedAt: nowStr }));
      } catch {
        // Ignore storage quota
      }
    } else if (configured) {
      fetchFromCloud();
    }
  }, [cacheKey, initialSchools, configured, fetchFromCloud]);

  const stats = useMemo(() => {
    const total = schools.length;
    const active = schools.filter((s) => s.has_shipment).length;
    const delivered = schools.filter((s) => s.is_delivered).length;
    const partial = schools.filter(isPartialDelivered).length;
    const transit = schools.filter((s) => s.has_shipment && !s.is_delivered).length;
    const pending = total - delivered;
    return { total, active, delivered, partial, transit, pending };
  }, [schools]);

  const kecamatans = useMemo(() => {
    return Array.from(new Set(schools.map((s) => s.kecamatan).filter(Boolean))).sort();
  }, [schools]);

  const bentuks = useMemo(() => {
    return Array.from(new Set(schools.map((s) => s.bentuk).filter(Boolean))).sort();
  }, [schools]);

  const availableDates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of schools) {
      const d = (s.waktu_terakhir || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        counts.set(d, (counts.get(d) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [schools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return schools
      .filter((s) => {
        if (tab === "active" && !s.has_shipment) return false;
        if (tab === "delivered" && !s.is_delivered) return false;
        if (tab === "partial" && !isPartialDelivered(s)) return false;
        if (tab === "transit" && (!s.has_shipment || s.is_delivered)) return false;
        if (kecFilter !== "ALL" && s.kecamatan !== kecFilter) return false;
        if (bentukFilter !== "ALL" && s.bentuk !== bentukFilter) return false;
        if (dateFilter !== "ALL" && !(s.waktu_terakhir || "").startsWith(dateFilter)) return false;
        if (q) {
          const hay = `${s.npsn} ${s.nama_sekolah} ${s.daftar_resi} ${s.lokasi_terakhir} ${s.kecamatan}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const wa = a.waktu_terakhir || "";
        const wb = b.waktu_terakhir || "";
        if (wb !== wa) return wb.localeCompare(wa);
        if (a.has_shipment !== b.has_shipment) return a.has_shipment ? -1 : 1;
        return (a.nama_sekolah || "").localeCompare(b.nama_sekolah || "");
      });
  }, [schools, tab, kecFilter, bentukFilter, dateFilter, query]);

  async function handleTriggerRegion(password: string) {
    if (!configured || running) return;
    setErrorMsg("");
    setRunning(true);
    setProgressPct(0);
    setProgressText(
      `Memulai tracking ${region.name} (${stats.delivered} sekolah DELIVERED otomatis dilewati, mengecek ${stats.pending} tersisa)...`
    );

    try {
      if (githubEnabled) {
        const res = await fetch("/api/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ region: region.slug, mode: "cloud", password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal memicu GitHub Actions");
        setProgressPct(100);
        setProgressText(data.message || "Job berjalan di GitHub Actions.");
        fetchRegionHistory();
        return;
      }

      let cursor = 0;
      let done = false;
      let foundTotal = 0;
      let newDeliv = 0;

      while (!done) {
        const res = await fetch("/api/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ region: region.slug, mode: "chunk", cursor, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal memproses batch");

        done = Boolean(data.done);
        cursor = Number(data.nextCursor || 0);
        const totalPending = Math.max(1, Number(data.totalPending || 1));
        foundTotal += Number(data.foundInChunk || 0);
        newDeliv += Number(data.newlyDelivered || 0);

        const pct = Math.min(100, Math.round((cursor / totalPending) * 100));
        setProgressPct(pct);
        setProgressText(
          `${cursor}/${totalPending} NPSN belum delivered dicek (${pct}%) · ${foundTotal} resi terupdate · +${newDeliv} baru DELIVERED`
        );
      }

      setProgressText("Selesai! Menyinkronkan data dari cloud...");
      await fetchFromCloud();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top nav + icon-only action buttons */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-sm font-semibold text-slate-800 hover:text-slate-950"
        >
          <ArrowLeft className="h-4 w-4" />
          Semua Wilayah
        </Link>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchFromCloud}
            disabled={!configured || syncingCloud || running}
            aria-label="Baca Cloud"
            title="Baca Cloud"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 active:bg-slate-100 hover:bg-slate-50 disabled:opacity-50"
          >
            <Cloud className={`h-4 w-4 ${syncingCloud ? "animate-pulse text-blue-600" : ""}`} />
          </button>
          <a
            href={`/api/export?region=${region.slug}&filter=${tab}&date=${dateFilter}`}
            aria-label="Download CSV"
            title="Download CSV"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 active:bg-slate-100 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
          </a>
          <button
            onClick={() => setPwOpen(true)}
            disabled={!configured || running}
            aria-label="Trigger Update"
            title="Trigger Update"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white active:bg-slate-800 hover:bg-slate-800 disabled:opacity-50"
          >
            {running ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Horizontal region pills */}
      <div className="no-scrollbar mb-5 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1">
        {REGIONS.map((r) => {
          const active = r.slug === region.slug;
          return (
            <Link
              key={r.slug}
              href={`/wilayah/${r.slug}`}
              className={`inline-flex min-h-[38px] shrink-0 snap-start items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 active:bg-slate-100 hover:bg-slate-100"
              }`}
            >
              {r.shortName}
            </Link>
          );
        })}
      </div>

      {/* Region Header */}
      <div className="mb-5 rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-slate-900">{region.name}</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            <span
              className={`h-2 w-2 rounded-full ${
                dataSource === "cloud" ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {dataSource === "cloud" ? "Data Cloud Supabase" : "Cache Lokal Browser"}
            {lastSyncTime ? ` · ${lastSyncTime}` : ""}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Total {stats.total.toLocaleString("id-ID")} NPSN ·{" "}
          <span className="font-semibold text-emerald-700">
            {stats.delivered} sekolah DELIVERED
          </span>{" "}
          (tetap tampil &amp; dilewati saat cek ulang) ·{" "}
          <span className="font-semibold text-blue-700">{stats.transit} dalam proses</span>
        </p>

        {/* Info Trigger Terakhir + Ringkasan Perubahan Wilayah */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <div>
            <span className="font-semibold text-slate-800">Trigger Terakhir:</span>{" "}
            {lastJob ? (
              <>
                <span className="tabular-nums">
                  {new Date(lastJob.finished_at || lastJob.started_at).toLocaleString("id-ID")}
                </span>{" "}
                ·{" "}
                <span
                  className={`font-semibold ${
                    lastJob.status === "completed"
                      ? "text-emerald-700"
                      : lastJob.status === "running"
                      ? "text-blue-700"
                      : "text-amber-700"
                  }`}
                >
                  {lastJob.status === "completed"
                    ? "Selesai"
                    : lastJob.status === "running"
                    ? "Sedang Berjalan"
                    : "Dikirim ke Cloud"}
                </span>
                {lastJob.message ? ` (${lastJob.message})` : ""}
              </>
            ) : (
              <span>Belum ada riwayat trigger</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {recentChanges.length > 0 && (
              <button
                type="button"
                onClick={() => setShowChanges((v) => !v)}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
              >
                <History className="h-3.5 w-3.5" />
                {recentChanges.length} Perubahan Terbaru
                {showChanges ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            )}
            <Link href="/histori" className="font-semibold text-slate-700 hover:underline">
              Histori &rarr;
            </Link>
          </div>
        </div>

        {showChanges && recentChanges.length > 0 && (
          <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white p-2.5 text-xs">
            <div className="divide-y divide-slate-100">
              {recentChanges.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <div>
                    <span className="font-semibold text-slate-900">{c.nama_sekolah}</span>{" "}
                    <span className="text-[11px] text-slate-500">
                      ({c.npsn} · {c.jumlah_unit} unit)
                    </span>
                    <div className="text-[11px] text-slate-600">
                      {c.old_status || "-"} &rarr; <strong>{c.new_status}</strong> ({c.new_lokasi})
                    </div>
                  </div>
                  <span className="text-[10px] tabular-nums text-slate-400">
                    {new Date(c.created_at).toLocaleString("id-ID")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
            {errorMsg}
          </div>
        )}

        {progressText && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
            <div className="flex justify-between text-xs font-medium text-slate-700">
              <span>{progressText}</span>
              <span className="tabular-nums font-semibold">{progressPct}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Controls: Tabs + View toggle + Filters */}
      <div className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
            {(
              [
                ["active", `Aktif (${stats.active})`],
                ["delivered", `DELIVERED (${stats.delivered})`],
                ["partial", `Kurang (${stats.partial})`],
                ["transit", `Proses (${stats.transit})`],
                ["all", `Semua (${stats.total})`],
              ] as Array<[StatusTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 active:bg-slate-200 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 rounded-lg border border-slate-200 p-0.5 sm:inline-flex">
            <button
              onClick={() => setViewMode("list")}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold ${
                viewMode === "list" ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Daftar
            </button>
            <button
              onClick={() => setViewMode("map")}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold ${
                viewMode === "map" ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Peta
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama sekolah, NPSN, resi, lokasi..."
              className="min-h-[42px] w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-base focus:border-slate-400 focus:outline-none sm:min-h-[36px] sm:text-xs"
            />
          </div>
          <select
            value={kecFilter}
            onChange={(e) => setKecFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-slate-400 focus:outline-none sm:min-h-[36px] sm:text-xs"
          >
            <option value="ALL">Semua Kecamatan ({kecamatans.length})</option>
            {kecamatans.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <select
            value={bentukFilter}
            onChange={(e) => setBentukFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-slate-400 focus:outline-none sm:min-h-[36px] sm:text-xs"
          >
            <option value="ALL">Semua Jenjang</option>
            {bentuks.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-slate-400 sm:top-2.5 sm:h-3.5 sm:w-3.5" />
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter Tanggal Update"
              className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-sm focus:border-slate-400 focus:outline-none sm:min-h-[36px] sm:text-xs"
            >
              <option value="ALL">Semua Tanggal ({availableDates.length})</option>
              {availableDates.map(([d, cnt]) => (
                <option key={d} value={d}>
                  {d} ({cnt})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {viewMode === "map" ? (
        <RegionMap schools={filtered} />
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Tidak ada data sekolah yang sesuai filter.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.slice(0, 200).map((s) => (
              <div key={s.npsn} className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {s.npsn} · {s.bentuk} · {s.kecamatan}
                    </span>
                    <button
                      type="button"
                      onClick={() => setHistoryTarget({ npsn: s.npsn, nama: s.nama_sekolah })}
                      className="block text-left text-sm font-bold text-slate-900 underline-offset-2 hover:text-blue-700 hover:underline"
                    >
                      {s.nama_sekolah}
                    </button>
                  </div>
                  {s.is_delivered ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      DELIVERED
                    </span>
                  ) : s.has_shipment && (s.status_terakhir || "").toUpperCase().startsWith("DELIVERED") ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      <Clock className="h-3 w-3" />
                      {typeof s.delivered_resi === "number" && s.jumlah_resi > s.delivered_resi
                        ? `DELIVERED (kurang ${s.jumlah_resi - s.delivered_resi})`
                        : "SEBAGIAN DELIVERED"}
                    </span>
                  ) : s.has_shipment ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                      <Clock className="h-3 w-3" />
                      PROSES
                    </span>
                  ) : (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      Belum Ada
                    </span>
                  )}
                </div>

                {s.has_shipment && (
                  <div className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-800">
                    <div>
                      <span className="font-semibold">Status:</span> {s.status_terakhir}
                    </div>
                    <div>
                      <span className="font-semibold">Posisi:</span> {s.lokasi_terakhir} (
                      <span className="font-medium tabular-nums text-slate-900">{s.waktu_terakhir}</span>)
                    </div>
                    <div className="truncate">
                      <span className="font-semibold">Resi ({s.jumlah_resi}):</span> {s.daftar_resi}
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryTarget({ npsn: s.npsn, nama: s.nama_sekolah })}
                      className="mt-1 inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      <History className="h-3 w-3" />
                      Lihat Riwayat Perjalanan
                    </button>
                  </div>
                )}

                {s.google_maps && (
                  <a
                    href={s.google_maps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Buka Google Maps <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">NPSN</th>
                  <th className="px-3 py-2.5">Sekolah</th>
                  <th className="px-3 py-2.5">Kecamatan</th>
                  <th className="px-3 py-2.5">Resi</th>
                  <th className="px-3 py-2.5">Status Terakhir</th>
                  <th className="px-3 py-2.5">Posisi &amp; Waktu</th>
                  <th className="px-3 py-2.5 text-right">Maps</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.slice(0, 500).map((s) => (
                  <tr key={s.npsn} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono text-slate-600">{s.npsn}</td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setHistoryTarget({ npsn: s.npsn, nama: s.nama_sekolah })}
                        className="text-left font-semibold text-slate-900 underline-offset-2 hover:text-blue-700 hover:underline"
                      >
                        {s.nama_sekolah}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {s.bentuk} · {s.status_sekolah}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{s.kecamatan}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-700">
                      {s.has_shipment ? (
                        <button
                          type="button"
                          onClick={() => setHistoryTarget({ npsn: s.npsn, nama: s.nama_sekolah })}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {s.jumlah_resi} resi
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {s.is_delivered ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          {s.status_terakhir}
                        </span>
                      ) : s.has_shipment && (s.status_terakhir || "").toUpperCase().startsWith("DELIVERED") ? (
                        <span
                          title="Sebagian unit sudah DELIVERED, sebagian unit lain masih dalam perjalanan"
                          className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800"
                        >
                          <Clock className="h-3 w-3" />
                          {typeof s.delivered_resi === "number" && s.jumlah_resi > s.delivered_resi
                            ? `DELIVERED (kurang ${s.jumlah_resi - s.delivered_resi}) · ${s.status_terakhir}`
                            : `SEBAGIAN · ${s.status_terakhir}`}
                        </span>
                      ) : s.has_shipment ? (
                        <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                          <Clock className="h-3 w-3" />
                          {s.status_terakhir}
                        </span>
                      ) : (
                        <span className="text-slate-400">Belum ada data</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-800">
                      {s.has_shipment ? (
                        <>
                          <div>{s.lokasi_terakhir}</div>
                          <div className="text-[11px] font-medium tabular-nums text-slate-700">{s.waktu_terakhir}</div>
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {s.google_maps ? (
                        <a
                          href={s.google_maps}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                        >
                          Maps <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > 500 && (
              <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-700">
                Menampilkan 500 dari {filtered.length} sekolah. Gunakan pencarian/filter atau Download CSV untuk melihat semua.
              </div>
            )}
          </div>
        </>
      )}

      <TriggerPasswordModal
        open={pwOpen}
        title={`Masukkan password untuk menjalankan Trigger Update ${region.name}:`}
        onClose={() => setPwOpen(false)}
        onConfirm={(password) => {
          setPwOpen(false);
          handleTriggerRegion(password);
        }}
      />

      <ShipmentHistoryModal
        open={Boolean(historyTarget)}
        npsn={historyTarget?.npsn || ""}
        namaSekolah={historyTarget?.nama || ""}
        onClose={() => setHistoryTarget(null)}
      />
    </div>
  );
}
