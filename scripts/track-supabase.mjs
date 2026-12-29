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
const targetJenjangRaw = (process.env.TARGET_JENJANG || "all").trim();
const targetJenjangList =
  targetJenjangRaw.toLowerCase() === "all" || !targetJenjangRaw
    ? null
    : targetJenjangRaw.split(",").map((s) => s.trim()).filter(Boolean);
const targetLabel = targetJenjangList ? `${targetRegion} · ${targetJenjangList.join(",")}` : targetRegion;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";
const APP_URL = (process.env.APP_URL || "https://ifp-tracker-2026.vercel.app").replace(/\/$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function sendTelegramChunks(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID || !text.trim()) return;
  const maxLen = 3800;
  const lines = text.split("\n");
  const chunks = [];
  let buf = "";
  for (const line of lines) {
    if ((buf + "\n" + line).length > maxLen && buf.length > 0) {
      chunks.push(buf);
      buf = line;
    } else {
      buf = buf ? `${buf}\n${line}` : line;
    }
  }
  if (buf) chunks.push(buf);

  for (const chunk of chunks) {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: chunk,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      console.warn("Telegram send warning:", res.status, await res.text());
    }
    await sleep(300);
  }
}

function formatTelegramSummary(changesPayload) {
  const isDeliv = (c) =>
    c.change_type === "DELIVERED" || String(c.new_status || "").toUpperCase().startsWith("DELIVERED");

  const todayStr = new Date().toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  let maxWaktu = "-";
  const byRegion = new Map();
  for (const c of changesPayload) {
    const w = String(c.waktu_terakhir || "").trim();
    if (w && (maxWaktu === "-" || w > maxWaktu)) maxWaktu = w;

    const reg = c.region_name || c.region_slug || "Lainnya";
    const slug = c.region_slug || "all";
    if (!byRegion.has(reg)) {
      byRegion.set(reg, {
        slug,
        deliv: { s: 0, u: 0 },
        baru: { s: 0, u: 0 },
        update: { s: 0, u: 0 },
      });
    }
    const bucket = byRegion.get(reg);
    const unit = Number(c.jumlah_unit || 0);
    if (isDeliv(c)) {
      bucket.deliv.s += 1;
      bucket.deliv.u += unit;
    } else if (c.change_type === "NEW_SHIPMENT") {
      bucket.baru.s += 1;
      bucket.baru.u += unit;
    } else {
      bucket.update.s += 1;
      bucket.update.u += unit;
    }
  }

  const out = [
    targetJenjangList ? `📦 UPDATE IFP 2026 (${escapeHtml(targetJenjangList.join(", "))})` : `📦 UPDATE IFP 2026`,
    `Tanggal : ${todayStr}`,
    `Update SarTrans Terakhir : ${maxWaktu}`,
  ];

  const regions = Array.from(byRegion.keys()).sort((a, b) => a.localeCompare(b));
  for (const reg of regions) {
    const b = byRegion.get(reg);
    const slugEnc = encodeURIComponent(b.slug);
    out.push("", `<b>${escapeHtml(reg)}</b>`, "----------------------------------");
    if (b.deliv.s > 0) {
      out.push(
        `<a href="${APP_URL}/histori?region=${slugEnc}&type=DELIVERED">DELIVERED</a>     : ${b.deliv.s} sekolah (${b.deliv.u} unit)`
      );
    }
    if (b.baru.s > 0) {
      out.push(
        `<a href="${APP_URL}/histori?region=${slugEnc}&type=NEW_SHIPMENT">Baru Masuk</a>    : ${b.baru.s} sekolah (${b.baru.u} unit)`
      );
    }
    if (b.update.s > 0) {
      out.push(
        `<a href="${APP_URL}/histori?region=${slugEnc}&type=STATUS_UPDATE">Update Status</a> : ${b.update.s} sekolah (${b.update.u} unit)`
      );
    }
  }

  return out.join("\n");
}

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
    if (targetJenjangList && targetJenjangList.length > 0) q = q.in("bentuk", targetJenjangList);
    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    pending.push(...data);
    if (data.length < 1000) break;
  }

  console.log(`Pending non-delivered schools to check (${targetLabel}): ${pending.length}`);
  const startedIso = new Date().toISOString();
  let jobId = null;
  try {
    const { data: jobRow } = await sb
      .from("tracking_jobs")
      .insert({
        region_slug: targetRegion,
        status: "running",
        total_pending: pending.length,
        message: `Memulai tracking cloud (${targetLabel})`,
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

    // Build byNpsn from ALL shipments in Supabase for touched NPSNs so partial SarTrans batch responses never drop earlier resi
    const touchedNpsns = Array.from(new Set(foundList.map((i) => i.npsn).filter(Boolean)));
    const byNpsn = new Map();
    for (let i = 0; i < touchedNpsns.length; i += 200) {
      const { data: fullRows } = await sb
        .from("shipments")
        .select("no_resi,npsn,tanggal_order,penerima_sartrans,waktu_terakhir,status_terakhir,lokasi_terakhir,is_delivered")
        .in("npsn", touchedNpsns.slice(i, i + 200));
      for (const row of fullRows || []) {
        const arr = byNpsn.get(row.npsn) || [];
        arr.push(row);
        byNpsn.set(row.npsn, arr);
      }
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
        const statusOrLocChanged =
          prev.status_terakhir !== latest.status_terakhir ||
          prev.lokasi_terakhir !== latest.lokasi_terakhir;

        if (!prev.has_shipment) {
          changeType = "NEW_SHIPMENT";
        } else if (!prev.is_delivered && allDelivered && statusOrLocChanged) {
          changeType = "DELIVERED";
        } else if (statusOrLocChanged) {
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
          delivered_resi: items.filter((x) => x.is_delivered).length,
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

    if (changesPayload.length > 0) {
      try {
        await sendTelegramChunks(formatTelegramSummary(changesPayload));
        console.log("Telegram notification sent.");
      } catch (tgErr) {
        console.warn("Telegram notification failed:", tgErr?.message || tgErr);
      }
    }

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
