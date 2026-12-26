import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.resolve(APP_DIR, "..");

// Load .env.local if present
const envPath = path.join(APP_DIR, ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Error: isi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di .env.local");
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const REGIONS = [
  { slug: "kab_mojokerto", name: "Kabupaten Mojokerto", npsn: "npsn_kab_mojokerto.csv", ring: "ringkasan_sekolah_ifp_kab_mojokerto_2026.csv", track: "tracking_ifp_kab_mojokerto_2026.csv" },
  { slug: "kota_mojokerto", name: "Kota Mojokerto", npsn: "npsn_kota_mojokerto.csv", ring: "ringkasan_sekolah_ifp_kota_mojokerto_2026.csv", track: "tracking_ifp_kota_mojokerto_2026.csv" },
  { slug: "kab_jombang", name: "Kabupaten Jombang", npsn: "npsn_jombang.csv", ring: "ringkasan_sekolah_ifp_jombang_2026.csv", track: "tracking_ifp_jombang_2026.csv" },
  { slug: "kab_lamongan", name: "Kabupaten Lamongan", npsn: "npsn_kab_lamongan.csv", ring: "ringkasan_sekolah_ifp_kab_lamongan_2026.csv", track: "tracking_ifp_kab_lamongan_2026.csv" },
  { slug: "kab_sidoarjo", name: "Kabupaten Sidoarjo", npsn: "npsn_kab_sidoarjo.csv", ring: "ringkasan_sekolah_ifp_kab_sidoarjo_2026.csv", track: "tracking_ifp_kab_sidoarjo_2026.csv" },
  { slug: "kota_surabaya", name: "Kota Surabaya", npsn: "npsn_kota_surabaya.csv", ring: "ringkasan_sekolah_ifp_kota_surabaya_2026.csv", track: "tracking_ifp_kota_surabaya_2026.csv" },
  { slug: "kab_bojonegoro", name: "Kabupaten Bojonegoro", npsn: "npsn_kab_bojonegoro.csv", ring: "ringkasan_sekolah_ifp_kab_bojonegoro_2026.csv", track: "tracking_ifp_kab_bojonegoro_2026.csv" },
  { slug: "kab_gresik", name: "Kabupaten Gresik", npsn: "npsn_kab_gresik.csv", ring: "ringkasan_sekolah_ifp_kab_gresik_2026.csv", track: "tracking_ifp_kab_gresik_2026.csv" },
];

function parseCsv(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const text = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell);
        cell = "";
      } else if (ch === "\r") {
        continue;
      } else if (ch === "\n") {
        row.push(cell);
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  if (rows.length <= 1) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (r[idx] ?? "").trim()));
    return obj;
  });
}

async function upsertInBatches(table, rows, conflictCol, batchSize = 500) {
  for (let i = 0; i < rows.length; i += batchSize) {
    const slice = rows.slice(i, i + batchSize);
    const { error } = await sb.from(table).upsert(slice, { onConflict: conflictCol });
    if (error) throw new Error(`${table} upsert error: ${error.message}`);
  }
}

async function main() {
  for (const reg of REGIONS) {
    const npsnRows = parseCsv(path.join(DATA_DIR, reg.npsn));
    const ringRows = parseCsv(path.join(DATA_DIR, reg.ring));
    const trackRows = parseCsv(path.join(DATA_DIR, reg.track));

    const ringByNpsn = Object.fromEntries(ringRows.map((r) => [r.npsn, r]));
    const nowIso = new Date().toISOString();

    const schoolPayload = npsnRows.map((s) => {
      const ring = ringByNpsn[s.npsn];
      const lat = ring?.lintang ? parseFloat(ring.lintang) : null;
      const lon = ring?.bujur ? parseFloat(ring.bujur) : null;
      const statusText = ring?.status_terakhir || "";
      const isDelivered = statusText.toUpperCase().startsWith("DELIVERED");
      return {
        npsn: s.npsn,
        region_slug: reg.slug,
        region_name: reg.name,
        nama_sekolah: s.nama_sekolah || "",
        bentuk: s.bentuk || "",
        status_sekolah: s.status || "",
        kategori: s.kategori || "",
        kecamatan: s.kecamatan || "",
        desa_kelurahan: s.desa_kelurahan || "",
        alamat: ring?.alamat || s.alamat || "",
        lintang: Number.isFinite(lat) ? lat : null,
        bujur: Number.isFinite(lon) ? lon : null,
        google_maps: ring?.google_maps || "",
        is_delivered: isDelivered,
        has_shipment: Boolean(ring),
        jumlah_resi: ring?.jumlah_resi ? parseInt(ring.jumlah_resi, 10) : 0,
        daftar_resi: ring?.daftar_resi || "",
        tanggal_order: ring?.tanggal_order || "",
        waktu_terakhir: ring?.waktu_terakhir || "",
        status_terakhir: statusText,
        lokasi_terakhir: ring?.lokasi_terakhir || "",
        updated_at: nowIso,
      };
    });

    await upsertInBatches("schools", schoolPayload, "npsn");

    const shipmentPayload = trackRows.map((t) => ({
      no_resi: t.no_resi,
      npsn: t.npsn,
      region_slug: reg.slug,
      tanggal_order: t.tanggal_order || "",
      penerima_sartrans: t.penerima_sartrans || "",
      waktu_terakhir: t.waktu_terakhir || "",
      status_terakhir: t.status_terakhir || "",
      lokasi_terakhir: t.lokasi_terakhir || "",
      total_event: t.total_event ? parseInt(t.total_event, 10) : 0,
      alamat_sartrans: t.alamat_sartrans || "",
      is_delivered: (t.status_terakhir || "").toUpperCase().startsWith("DELIVERED"),
      updated_at: nowIso,
    }));

    if (shipmentPayload.length > 0) {
      await upsertInBatches("shipments", shipmentPayload, "no_resi");
    }

    console.log(
      `[OK] ${reg.name}: ${schoolPayload.length} schools, ${shipmentPayload.length} resi`
    );
  }
  console.log("Seed Supabase selesai!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
