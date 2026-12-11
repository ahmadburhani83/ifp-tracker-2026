"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, Clock, History, PackagePlus, RefreshCw, Truck } from "lucide-react";
import { REGIONS, REGION_MAP } from "@/lib/regions";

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
}

export default function HistoriPage() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [changes, setChanges] = useState<ChangeRow[]>([]);
  const [regionFilter, setRegionFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return changes.filter((c) => {
      if (typeFilter !== "ALL" && c.change_type !== typeFilter) return false;
      if (q) {
        const hay = `${c.npsn} ${c.nama_sekolah} ${c.kecamatan} ${c.new_status} ${c.new_lokasi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [changes, typeFilter, query]);

  const totalUnits = filtered.reduce((acc, c) => acc + (c.jumlah_unit || 0), 0);
  const newCount = filtered.filter((c) => c.change_type === "NEW_SHIPMENT").length;
  const delivCount = filtered.filter((c) => c.change_type === "DELIVERED").length;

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
      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
        <Clock className="h-3 w-3" />
        Dikirim ke Cloud
      </span>
    );
  }

  function renderBadge(type: string) {
    if (type === "NEW_SHIPMENT") {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
          <PackagePlus className="h-3 w-3" />
          Baru Masuk
        </span>
      );
    }
    if (type === "DELIVERED") {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
          <CheckCircle2 className="h-3 w-3" />
          DELIVERED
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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Dashboard
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-xl font-bold text-slate-900">
            <History className="h-5 w-5 text-slate-700" />
            Histori Trigger &amp; Perubahan Data
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Mencatat tanggal/jam &amp; status terakhir setiap eksekusi Trigger, serta sekolah dan unit yang berubah.
          </p>
        </div>

        <button
          onClick={loadChanges}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Baca Cloud
        </button>
      </div>

      {/* Riwayat Trigger (Tanggal/Jam & Status Terakhir) */}
      <section className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Riwayat Eksekusi Trigger ({jobs.length})
        </h2>
        {jobs.length === 0 ? (
          <p className="text-xs text-slate-500">
            Belum ada riwayat trigger tercatat. Klik tombol Trigger di Dashboard atau Detail Wilayah untuk mulai mencatat.
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {j.region_slug === "all"
                      ? "Semua Wilayah"
                      : REGION_MAP[j.region_slug]?.name || j.region_slug}
                  </div>
                  <div className="text-[11px] text-slate-600">{j.message || "-"}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {renderJobBadge(j.status)}
                  <span className="text-[11px] tabular-nums text-slate-400">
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
          <div className="text-xs text-slate-500">Sekolah Berubah</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{filtered.length}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="text-xs text-slate-500">Total Unit Terdampak</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{totalUnits} unit</div>
        </div>
        <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3.5">
          <div className="text-xs text-purple-700">Baru Masuk</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-purple-700">{newCount}</div>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50/50 p-3.5">
          <div className="text-xs text-green-700">Baru DELIVERED</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-green-700">{delivCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-4">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama sekolah / NPSN / lokasi..."
          className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none sm:col-span-2 sm:text-xs"
        />
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm sm:text-xs"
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
          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm sm:text-xs"
        >
          <option value="ALL">Semua Jenis Perubahan</option>
          <option value="NEW_SHIPMENT">Baru Masuk</option>
          <option value="DELIVERED">Baru DELIVERED</option>
          <option value="STATUS_UPDATE">Update Status</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat histori perubahan...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Belum ada catatan perubahan sekolah. Perubahan akan tercatat otomatis setiap kali tombol Trigger ditekan dan ada data baru/berubah.
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filtered.map((c) => (
              <div key={c.id} className="rounded-lg border border-slate-200 bg-white p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-slate-500">
                      {c.region_name} · {c.kecamatan}
                    </div>
                    <div className="text-sm font-bold text-slate-900">{c.nama_sekolah}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      NPSN: {c.npsn} · <strong className="text-slate-800">{c.jumlah_unit} unit</strong>
                    </div>
                  </div>
                  {renderBadge(c.change_type)}
                </div>
                <div className="mt-2 border-t border-slate-100 pt-2 text-slate-600">
                  <div>
                    <strong>Status:</strong> {c.old_status || "-"} &rarr; <strong>{c.new_status}</strong>
                  </div>
                  <div>
                    <strong>Lokasi:</strong> {c.old_lokasi || "-"} &rarr; <strong>{c.new_lokasi}</strong>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Dicatat: {new Date(c.created_at).toLocaleString("id-ID")}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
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
                    <td className="px-3 py-2.5 tabular-nums text-slate-500">
                      {new Date(c.created_at).toLocaleString("id-ID")}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{c.nama_sekolah}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.npsn} · {c.region_name} ({c.kecamatan})
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-bold tabular-nums text-slate-900">
                      {c.jumlah_unit} unit
                    </td>
                    <td className="px-3 py-2.5">{renderBadge(c.change_type)}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      <div>
                        <span className="text-slate-400">{c.old_status || "-"}</span> &rarr;{" "}
                        <span className="font-semibold text-slate-900">{c.new_status}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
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
    </main>
  );
}
