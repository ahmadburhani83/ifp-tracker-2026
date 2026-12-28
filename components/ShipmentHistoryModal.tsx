"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Package, RefreshCw, X } from "lucide-react";

export interface ShipmentEventRow {
  waktu: string;
  proses: string;
  lokasi: string;
}

export interface ShipmentDetailRow {
  no_resi: string;
  npsn: string;
  tanggal_order?: string;
  penerima_sartrans?: string;
  alamat_sartrans?: string;
  waktu_terakhir?: string;
  status_terakhir?: string;
  lokasi_terakhir?: string;
  is_delivered?: boolean;
  events?: ShipmentEventRow[] | null;
}

interface Props {
  open: boolean;
  npsn: string;
  namaSekolah: string;
  onClose: () => void;
}

export default function ShipmentHistoryModal({
  open,
  npsn,
  namaSekolah,
  onClose,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [shipments, setShipments] = useState<ShipmentDetailRow[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (!open || !npsn) return;
    let active = true;
    setLoading(true);
    setError("");
    setShipments([]);
    setSelectedIdx(0);

    fetch(`/api/shipments?npsn=${encodeURIComponent(npsn)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal memuat riwayat resi");
        if (active) {
          setShipments(data.shipments || []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Gagal memuat data");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, npsn]);

  if (!open) return null;

  const current = shipments[selectedIdx] || null;
  const events = Array.isArray(current?.events) ? current.events : [];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Package className="h-3.5 w-3.5 text-slate-700" />
              <span className="font-mono">NPSN {npsn}</span>
              {shipments.length > 0 && (
                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-800">
                  {shipments.length} Unit
                </span>
              )}
            </div>
            <h2 className="mt-0.5 truncate text-base font-bold text-slate-900">
              {namaSekolah}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-12 text-center">
              <RefreshCw className="h-6 w-6 animate-spin text-blue-600" />
              <div className="text-sm font-semibold text-slate-900">
                Memuat Riwayat Perjalanan Resi...
              </div>
              <div className="text-xs text-slate-600">
                Mengambil detail Waktu, Proses, dan Lokasi dari cloud / SarTrans.
              </div>
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800">
              {error}
            </div>
          ) : shipments.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-700">
              Belum ada data resi pengiriman 2026 di SarTrans untuk sekolah ini.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Resi Tabs if > 1 unit */}
              {shipments.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {shipments.map((s, idx) => (
                    <button
                      key={s.no_resi}
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        selectedIdx === idx
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Unit {idx + 1} · <span className="font-mono">{s.no_resi}</span>
                    </button>
                  ))}
                </div>
              )}

              {current && (
                <>
                  {/* Resi Summary */}
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-slate-600">No. Resi:</span>{" "}
                      <span className="font-mono font-bold text-slate-900">{current.no_resi}</span>
                    </div>
                    <div>
                      <span className="text-slate-600">Tanggal Order:</span>{" "}
                      <span className="font-semibold tabular-nums text-slate-900">
                        {current.tanggal_order || "-"}
                      </span>
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                      <span className="text-slate-600">Status Terakhir:</span>
                      {current.is_delivered ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          {current.status_terakhir}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
                          <Clock className="h-3 w-3" />
                          {current.status_terakhir}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tabel Waktu | Proses | Lokasi */}
                  {events.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-100 font-bold text-slate-800">
                          <tr>
                            <th className="whitespace-nowrap px-3 py-2.5">Waktu</th>
                            <th className="px-3 py-2.5">Proses</th>
                            <th className="px-3 py-2.5">Lokasi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {events.map((ev, idx) => {
                            const isDeliv = ev.proses.toUpperCase().startsWith("DELIVERED");
                            return (
                              <tr
                                key={`${ev.waktu}-${idx}`}
                                className={isDeliv ? "bg-emerald-50/70" : "hover:bg-slate-50"}
                              >
                                <td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums text-slate-900">
                                  {ev.waktu}
                                </td>
                                <td
                                  className={`px-3 py-2 ${
                                    isDeliv ? "font-bold text-emerald-800" : "font-medium text-slate-900"
                                  }`}
                                >
                                  {ev.proses}
                                </td>
                                <td className="px-3 py-2 text-slate-800">
                                  {ev.lokasi || "-"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                      Detail riwayat proses belum tersedia untuk resi ini.
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
