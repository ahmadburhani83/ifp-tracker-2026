import { createClient } from "@supabase/supabase-js";
import { querySartransBatch } from "../lib/sartrans.ts";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing Supabase env vars");
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const targetRegion = process.env.TARGET_REGION || "all";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // Fetch ONLY schools where is_delivered = false
  const pending = [];
  for (let from = 0; from < 25000; from += 1000) {
    let q = sb
      .from("schools")
      .select(
        "npsn, region_slug, region_name, nama_sekolah, kecamatan, daftar_resi, has_shipment, is_delivered, status_terakhir, lokasi_terakhir, jumlah_resi"
      )
      .eq("is_kemendikbud", true)
      .eq("is_delivered", false)
      .order("npsn", { ascending: true })
      .range(from, from + 999);
    if (targetRegion !== "all") q = q.eq("region_slug", targetRegion);
    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    pending.push(...data);
    if (data.length < 1000) break;
  }

  console.log(`Pending non-delivered schools to check (${targetRegion}): ${pending.length}`);
  const startedIso = new Date().toISOString();
  let jobId = null;
  try {
    const { data: jobRow } = await sb
      .from("tracking_jobs")
      .insert({
        region_slug: targetRegion,
        status: "running",
        total_pending: pending.length,
        message: `Memulai tracking cloud (${targetRegion})`,
        started_at: startedIso,
      })
      .select("id")
      .single();
    jobId = jobRow?.id ?? null;
  } catch {
    // Non-fatal
  }

  const prevByNpsn = new Map(pending.map((r) => [r.npsn, r]));
  const npsnToRegion = Object.fromEntries(pending.map((r) => [r.npsn, r.region_slug]));
  const foundByResi = new Map();

  for (let i = 0; i < pending.length; i += 10) {
    await sleep(500);
    const batch = pending.slice(i, i + 10).map((r) => r.npsn);
    try {
      const items = await querySartransBatch(batch, "2026");
      for (const item of items) foundByResi.set(item.no_resi, item);
    } catch (e) {
      console.warn(`Batch ${i} warning:`, e.message);
    }
    if ((i / 10 + 1) % 50 === 0) {
      console.log(`Progress: ${i + batch.length}/${pending.length} NPSN | Found: ${foundByResi.size} resi`);
    }
  }

  // Refresh known non-delivered resi directly
  const knownResi = [];
  for (const r of pending) {
    if (r.has_shipment && r.daftar_resi) {
      for (const resi of String(r.daftar_resi).split(";")) {
        const clean = resi.trim();
        if (clean && !foundByResi.has(clean)) knownResi.push(clean);
      }
    }
  }
  for (let i = 0; i < knownResi.length; i += 10) {
    await sleep(500);
    try {
      const items = await querySartransBatch(knownResi.slice(i, i + 10), "2026");
      for (const item of items) foundByResi.set(item.no_resi, item);
    } catch {
      // ignore
    }
  }

  const foundList = Array.from(foundByResi.values());
  const nowIso = new Date().toISOString();
  console.log(`Total resi updated: ${foundList.length}`);

  if (foundList.length > 0) {
    const shipmentRows = foundList.map((item) => ({
      no_resi: item.no_resi,
      npsn: item.npsn,
      region_slug: npsnToRegion[item.npsn] || targetRegion,
      tanggal_order: item.tanggal_order,
      penerima_sartrans: item.penerima_sartrans,
      waktu_terakhir: item.waktu_terakhir,
      status_terakhir: item.status_terakhir,
      lokasi_terakhir: item.lokasi_terakhir,
      total_event: item.total_event,
      alamat_sartrans: item.alamat_sartrans,
      is_delivered: item.is_delivered,
      events: item.events,
      updated_at: nowIso,
    }));

    for (let i = 0; i < shipmentRows.length; i += 500) {
      await sb.from("shipments").upsert(shipmentRows.slice(i, i + 500), { onConflict: "no_resi" });
    }

    const byNpsn = new Map();
    for (const item of foundList) {
      const arr = byNpsn.get(item.npsn) || [];
      arr.push(item);
      byNpsn.set(item.npsn, arr);
    }

    const batchId = `gha_${Date.now()}`;
    const changesPayload = [];

    for (const [npsn, items] of byNpsn.entries()) {
      items.sort((a, b) => a.waktu_terakhir.localeCompare(b.waktu_terakhir));
      const latest = items[items.length - 1];
      const allDelivered = items.every((x) => x.is_delivered);

      const prev = prevByNpsn.get(npsn);
      if (prev) {
        let changeType = null;
        if (!prev.has_shipment) {
          changeType = "NEW_SHIPMENT";
        } else if (!prev.is_delivered && allDelivered) {
          changeType = "DELIVERED";
        } else if (
          prev.status_terakhir !== latest.status_terakhir ||
          prev.lokasi_terakhir !== latest.lokasi_terakhir ||
          prev.jumlah_resi !== items.length
        ) {
          changeType = "STATUS_UPDATE";
        }

        if (changeType) {
          changesPayload.push({
            batch_id: batchId,
            region_slug: prev.region_slug,
            region_name: prev.region_name || prev.region_slug,
            npsn,
            nama_sekolah: prev.nama_sekolah || latest.penerima_sartrans,
            kecamatan: prev.kecamatan || "",
            change_type: changeType,
            jumlah_unit: items.length,
            old_status: prev.status_terakhir || "",
            new_status: latest.status_terakhir,
            old_lokasi: prev.lokasi_terakhir || "",
            new_lokasi: latest.lokasi_terakhir,
            waktu_terakhir: latest.waktu_terakhir,
            source: "github_actions",
          });
        }
      }

      await sb
        .from("schools")
        .update({
          has_shipment: true,
          is_delivered: allDelivered,
          jumlah_resi: items.length,
          daftar_resi: items.map((x) => x.no_resi).join(";"),
          tanggal_order: items[0].tanggal_order,
          waktu_terakhir: latest.waktu_terakhir,
          status_terakhir: latest.status_terakhir,
          lokasi_terakhir: latest.lokasi_terakhir,
          last_checked_at: nowIso,
          updated_at: nowIso,
        })
        .eq("npsn", npsn);
    }

    for (let i = 0; i < changesPayload.length; i += 300) {
      await sb.from("tracking_changes").insert(changesPayload.slice(i, i + 300));
    }
    console.log(`Logged ${changesPayload.length} changes to tracking_changes.`);

    if (jobId) {
      const delivCount = changesPayload.filter((c) => c.change_type === "DELIVERED").length;
      await sb
        .from("tracking_jobs")
        .update({
          status: "completed",
          processed_count: pending.length,
          found_count: foundList.length,
          newly_delivered: delivCount,
          message: `Selesai (${targetRegion}): ${byNpsn.size} sekolah aktif terupdate, ${changesPayload.length} perubahan dicatat`,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    }
  } else if (jobId) {
    await sb
      .from("tracking_jobs")
      .update({
        status: "completed",
        processed_count: pending.length,
        found_count: 0,
        newly_delivered: 0,
        message: `Selesai (${targetRegion}): tidak ada resi baru/perubahan`,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
  }
  console.log("Selesai update Supabase!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
