"use client";

import { useEffect, useRef } from "react";

export interface SchoolRow {
  npsn: string;
  region_slug: string;
  nama_sekolah: string;
  bentuk: string;
  status_sekolah: string;
  kecamatan: string;
  alamat: string;
  lintang: number | null;
  bujur: number | null;
  google_maps: string;
  is_delivered: boolean;
  has_shipment: boolean;
  jumlah_resi: number;
  delivered_resi?: number;
  daftar_resi: string;
  tanggal_order: string;
  waktu_terakhir: string;
  status_terakhir: string;
  lokasi_terakhir: string;
}

declare global {
  interface Window {
    L?: {
      map: (el: HTMLElement, opts: Record<string, unknown>) => unknown;
      tileLayer: (url: string, opts: Record<string, unknown>) => unknown;
      control: { layers: (layers: Record<string, unknown>) => { addTo: (m: unknown) => void } };
      circleMarker: (latlng: [number, number], opts: Record<string, unknown>) => {
        addTo: (m: unknown) => {
          bindTooltip: (t: string, o?: Record<string, unknown>) => void;
          bindPopup: (html: string) => void;
        };
      };
      latLngBounds: () => { extend: (ll: [number, number]) => void; pad: (n: number) => unknown };
    };
  }
}

export default function RegionMap({ schools }: { schools: SchoolRow[] }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const withCoords = schools.filter(
      (s) => typeof s.lintang === "number" && typeof s.bujur === "number" && s.lintang !== 0 && s.bujur !== 0
    );

    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    let mapInstance: { remove?: () => void } | null = null;

    function initMap() {
      const L = window.L;
      const el = containerRef.current;
      if (!L || !el) return;

      const googleRoad = L.tileLayer("https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", {
        maxZoom: 20,
        attribution: "&copy; Google Maps",
      });
      const carto = L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap &copy; CARTO",
      });
      const googleHybrid = L.tileLayer("https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", {
        maxZoom: 20,
        attribution: "&copy; Google Maps",
      });

      const map = L.map(el, { layers: [googleRoad] }) as {
        fitBounds: (b: unknown) => void;
        setView: (ll: [number, number], z: number) => void;
        remove: () => void;
      };
      mapInstance = map;
      L.control.layers({ "Google Maps": googleRoad, "Peta Jalan (Carto)": carto, "Satelit (Google)": googleHybrid }).addTo(map);

      if (withCoords.length === 0) {
        map.setView([-7.5, 112.4], 10);
        return;
      }

      const bounds = L.latLngBounds();
      withCoords.forEach((s, idx) => {
        const lat = s.lintang as number;
        const lon = s.bujur as number;
        const color = s.is_delivered ? "#16a34a" : "#2563eb";
        const marker = L.circleMarker([lat, lon], {
          radius: 8,
          fillColor: color,
          color: "#ffffff",
          weight: 2,
          opacity: 1,
          fillOpacity: 0.9,
        }).addTo(map);

        marker.bindTooltip(`${idx + 1}. ${s.nama_sekolah} (${s.is_delivered ? "DELIVERED" : s.lokasi_terakhir})`, {
          direction: "top",
        });

        const gmaps = s.google_maps || `https://www.google.com/maps?q=${lat},${lon}`;
        marker.bindPopup(`
          <div style="min-width:220px;font-size:12px;line-height:1.45">
            <div style="font-weight:700;font-size:13px;margin-bottom:4px">${s.nama_sekolah}</div>
            <div><b>NPSN:</b> ${s.npsn} (${s.bentuk})</div>
            <div><b>Kecamatan:</b> ${s.kecamatan}</div>
            <div><b>Alamat:</b> ${s.alamat || "-"}</div>
            <div><b>Resi (${s.jumlah_resi}):</b> ${s.daftar_resi || "-"}</div>
            <div><b>Status:</b> ${s.status_terakhir || "-"}</div>
            <div><b>Lokasi:</b> ${s.lokasi_terakhir || "-"}</div>
            <div><b>Update:</b> ${s.waktu_terakhir || "-"}</div>
            <a href="${gmaps}" target="_blank" rel="noopener noreferrer"
               style="display:inline-block;margin-top:8px;padding:5px 10px;background:#0f172a;color:#fff;text-decoration:none;border-radius:4px;font-weight:600">
              Buka di Google Maps
            </a>
          </div>
        `);
        bounds.extend([lat, lon]);
      });

      map.fitBounds(bounds.pad(0.12));
    }

    if (window.L) {
      initMap();
    } else {
      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = initMap;
      document.body.appendChild(script);
    }

    return () => {
      if (mapInstance?.remove) mapInstance.remove();
    };
  }, [schools]);

  const withCoordsCount = schools.filter(
    (s) => typeof s.lintang === "number" && typeof s.bujur === "number" && s.lintang !== 0 && s.bujur !== 0
  ).length;

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        <span>
          Menampilkan <strong className="tabular-nums text-slate-900">{withCoordsCount}</strong> titik koordinat sekolah
        </span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            DELIVERED
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
            Dalam Proses
          </span>
        </div>
      </div>
      <div ref={containerRef} className="h-[65vh] min-h-[420px] w-full" />
    </div>
  );
}
