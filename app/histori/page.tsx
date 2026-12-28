"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, Clock, Cloud, History, PackagePlus, RefreshCw, Truck } from "lucide-react";
import { REGIONS, REGION_MAP } from "@/lib/regions";
import ShipmentHistoryModal from "@/components/ShipmentHistoryModal";

interface JobRow {
  id: string;
  region_slug: string;
  status: string;
  total_pending: number;
  processed_count: number;
  found_count: number;
  newly_delivered: number;
  message: string;
  started_at: string;
  finished_at: string | null;
}

interface ChangeRow {
  id: string;
  batch_id: string;
  region_slug: string;
  region_name: string;
  npsn: string;
  nama_sekolah: string;
  kecamatan: string;
  change_type: "NEW_SHIPMENT" | "DELIVERED" | "STATUS_UPDATE" | string;
  jumlah_unit: number;
  old_status: string;
  new_status: string;
  old_lokasi: string;
  new_lokasi: string;
  waktu_terakhir: string;
  source: string;
  created_at: string;
  school_is_delivered?: boolean | null;
  school_jumlah_resi?: number | null;
  school_delivered_resi?: number | null;
}

export default function HistoriPage() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [changes, setChanges] = useState<ChangeRow[]>([]);
  const [regionFilter, setRegionFilter] = useState(() => {
    if (typeof window !== "undefined") {
      const r = new URLSearchParams(window.location.search).get("region");
      if (r && (r === "all" || REGION_MAP[r])) return r;
    }
    return "all";
  });
  const [typeFilter, setTypeFilter] = useState(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("type");
      if (t && ["ALL", "NEW_SHIPMENT", "DELIVERED", "PARTIAL", "STATUS_UPDATE"].includes(t)) return t;
    }
    return "ALL";
  });
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [historyTarget, setHistoryTarget] = useState<{ npsn: string; nama: string } | null>(null);

  const loadChanges = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/changes?region=${regionFilter}&limit=200`, {
        cache: "no-store",
      });
      const json = await res.json();
      setJobs(json.jobs || []);
      setChanges(json.changes || []);
    } finally {
      setLoading(false);
    }
  }, [regionFilter]);

  useEffect(() => {
    loadChanges();
  }, [loadChanges]);

  useEffect(() => {
    const onReadCloud = () => loadChanges();
    window.addEventListener("ifp:read-cloud", onReadCloud);
    return () => window.removeEventListener("ifp:read-cloud", onReadCloud);
  }, [loadChanges]);

  const isPartialChange = (c: ChangeRow) =>
    (c.new_status || "").toUpperCase().startsWith("DELIVERED") &&
    c.school_is_delivered === false &&
    typeof c.school_jumlah_resi === "number" &&
    typeof c.school_delivered_resi === "number" &&
    c.school_jumlah_resi > c.school_delivered_resi;

  const isDeliveredChange = (c: ChangeRow) =>
    c.change_type === "DELIVERED" ||
    (c.new_status || "").toUpperCase().startsWith("DELIVERED");

  const availableDates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of changes) {
      const d = (c.waktu_terakhir || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        counts.set(d, (counts.get(d) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [changes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return changes
      .filter((c) => {
        if (typeFilter === "PARTIAL") {
          if (!isPartialChange(c)) return false;
        } else if (typeFilter === "DELIVERED") {
          if (!isDeliveredChange(c)) return false;
        } else if (typeFilter !== "ALL" && c.change_type !== typeFilter) {
          return false;
        }
        if (dateFilter !== "ALL" && !(c.waktu_terakhir || "").startsWith(dateFilter)) return false;
        if (q) {
          const hay = `${c.npsn} ${c.nama_sekolah} ${c.kecamatan} ${c.new_status} ${c.new_lokasi}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const wa = a.waktu_terakhir || "";
        const wb = b.waktu_terakhir || "";
        if (wb !== wa) return wb.localeCompare(wa);
        return (b.created_at || "").localeCompare(a.created_at || "");
      });
  }, [changes, typeFilter, dateFilter, query]);

  const totalUnits = filtered.reduce((acc, c) => acc + (c.jumlah_unit || 0), 0);
  const newCount = filtered.filter((c) => c.change_type === "NEW_SHIPMENT").length;
  const delivCount = filtered.filter(isDeliveredChange).length;

  function renderJobBadge(status: string) {
    if (status === "completed") {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
          <CheckCircle2 className="h-3 w-3" />
          Selesai
        </span>
      );
    }
    if (status === "running") {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
          <RefreshCw className="h-3 w-3 animate-spin" />
          Berjalan
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
        <Clock className="h-3 w-3" />
        Dikirim ke Cloud
      </span>
    );
  }

  function renderBadge(c: ChangeRow) {
    if (isPartialChange(c)) {
      const kurang = (c.school_jumlah_resi || 0) - (c.school_delivered_resi || 0);
      return (
        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          <Clock className="h-3 w-3" />
          DELIVERED (kurang {kurang})
        </span>
      );
    }
    if (isDeliveredChange(c)) {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
          <CheckCircle2 className="h-3 w-3" />
          DELIVERED
        </span>
      );
    }
    if (c.change_type === "NEW_SHIPMENT") {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
          <PackagePlus className="h-3 w-3" />
          Baru Masuk
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
        <Truck className="h-3 w-3" />
        Update Status
      </span>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Pop-up Loading saat baca cloud */}
      {loading && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 px-4 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-5 text-center shadow-lg">
            <RefreshCw className="h-7 w-7 animate-spin text-blue-600" />
            <div className="text-sm font-bold text-slate-900">Membaca Data Cloud...</div>
            <p className="text-xs text-slate-700">
              Sedang mengambil riwayat trigger &amp; perubahan terbaru dari Supabase.
            </p>
          </div>
        </div>
      )}

      <div className="mb-5 flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-xl font-bold text-slate-900">
            <History className="h-5 w-5 text-slate-800" />
            Histori Trigger &amp; Perubahan Data
          </h1>
          <p className="mt-1 text-xs text-slate-700">
            Tanggal/jam &amp; status terakhir eksekusi Trigger, serta sekolah dan unit yang berubah.
          </p>
        </div>

        <button
          onClick={loadChanges}
          disabled={loading}
          aria-label="Baca Cloud"
          title="Baca Cloud"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <Cloud className={`h-4 w-4 ${loading ? "animate-pulse text-blue-600" : ""}`} />
        </button>
      </div>

      {/* Riwayat Trigger (Tanggal/Jam & Status Terakhir) */}
      <section className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Riwayat Eksekusi Trigger ({jobs.length})
        </h2>
        {jobs.length === 0 ? (
          <p className="text-xs text-slate-700">
            Belum ada riwayat trigger tercatat. Klik tombol Trigger untuk mulai mencatat.
          </p>
        ) : (
          <div className="max-h-60 space-y-2 overflow-y-auto">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {j.region_slug === "all"
                      ? "Semua Wilayah"
                      : REGION_MAP[j.region_slug]?.name || j.region_slug}
                  </div>
                  <div className="text-[11px] text-slate-700">{j.message || "-"}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {renderJobBadge(j.status)}
                  <span className="text-[11px] font-medium tabular-nums text-slate-800">
                    {new Date(j.finished_at || j.started_at).toLocaleString("id-ID")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Summary Perubahan Sekolah */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-700">Sekolah Berubah</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{filtered.length}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-700">Total Unit Terdampak</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{totalUnits} unit</div>
        </div>
        <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3.5">
          <div className="text-xs font-medium text-purple-800">Baru Masuk</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-purple-800">{newCount}</div>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50/50 p-3.5">
          <div className="text-xs font-medium text-green-800">Baru DELIVERED</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-green-800">{delivCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama sekolah / NPSN / lokasi..."
          className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none sm:col-span-2 sm:text-xs"
        />
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:text-xs"
        >
          <option value="all">Semua Kabupaten/Kota</option>
          {REGIONS.map((r) => (
            <option key={r.slug} value={r.slug}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:text-xs"
        >
          <option value="ALL">Semua Jenis Perubahan</option>
          <option value="NEW_SHIPMENT">Baru Masuk</option>
          <option value="DELIVERED">Baru DELIVERED</option>
          <option value="PARTIAL">DELIVERED (Kurang Unit)</option>
          <option value="STATUS_UPDATE">Update Status</option>
        </select>
        <select
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter Tanggal SarTrans"
          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:text-xs"
        >
          <option value="ALL">Semua Tanggal ({availableDates.length})</option>
          {availableDates.map(([d, cnt]) => (
            <option key={d} value={d}>
              {d} ({cnt})
            </option>
          ))}
        </select>
      </div>

      {!loading && filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-700">
          Belum ada catatan perubahan sekolah. Perubahan akan tercatat otomatis setiap kali tombol Trigger ditekan dan ada data baru/berubah.
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filtered.map((c) => (
              <div key={c.id} className="rounded-lg border border-slate-200 bg-white p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-slate-700">
                      {c.region_name} · {c.kecamatan}
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryTarget({ npsn: c.npsn, nama: c.nama_sekolah })}
                      className="text-left text-sm font-bold text-slate-900 underline-offset-2 hover:text-blue-700 hover:underline"
                    >
                      {c.nama_sekolah}
                    </button>
                    <div className="font-mono text-[11px] text-slate-700">
                      NPSN: {c.npsn} · <strong className="text-slate-900">{c.jumlah_unit} unit</strong>
                    </div>
                  </div>
                  {renderBadge(c)}
                </div>
                <div className="mt-2 border-t border-slate-100 pt-2 text-slate-800">
                  <div>
                    <strong>Status:</strong> {c.old_status || "-"} &rarr; <strong>{c.new_status}</strong>
                  </div>
                  <div>
                    <strong>Lokasi:</strong> {c.old_lokasi || "-"} &rarr; <strong>{c.new_lokasi}</strong>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] font-medium tabular-nums text-slate-700">
                    <span>SarTrans: {c.waktu_terakhir || "-"}</span>
                    <span>Dicatat: {new Date(c.created_at).toLocaleString("id-ID")}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-800">
                <tr>
                  <th className="px-3 py-2.5">Waktu SarTrans</th>
                  <th className="px-3 py-2.5">Waktu Catat</th>
                  <th className="px-3 py-2.5">Wilayah &amp; Sekolah</th>
                  <th className="px-3 py-2.5">Unit</th>
                  <th className="px-3 py-2.5">Jenis</th>
                  <th className="px-3 py-2.5">Perubahan Status &amp; Lokasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-slate-900">
                      {c.waktu_terakhir || "-"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium tabular-nums text-slate-700">
                      {new Date(c.created_at).toLocaleString("id-ID")}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setHistoryTarget({ npsn: c.npsn, nama: c.nama_sekolah })}
                        className="text-left font-semibold text-slate-900 underline-offset-2 hover:text-blue-700 hover:underline"
                      >
                        {c.nama_sekolah}
                      </button>
                      <div className="text-[11px] text-slate-700">
                        {c.npsn} · {c.region_name} ({c.kecamatan})
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-bold tabular-nums text-slate-900">
                      {c.jumlah_unit} unit
                    </td>
                    <td className="px-3 py-2.5">{renderBadge(c)}</td>
                    <td className="px-3 py-2.5 text-slate-800">
                      <div>
                        <span className="text-slate-600">{c.old_status || "-"}</span> &rarr;{" "}
                        <span className="font-semibold text-slate-900">{c.new_status}</span>
                      </div>
                      <div className="text-[11px] text-slate-700">
                        {c.old_lokasi || "-"} &rarr; {c.new_lokasi}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ShipmentHistoryModal
        open={Boolean(historyTarget)}
        npsn={historyTarget?.npsn || ""}
        namaSekolah={historyTarget?.nama || ""}
        onClose={() => setHistoryTarget(null)}
      />
    </main>
  );
}
