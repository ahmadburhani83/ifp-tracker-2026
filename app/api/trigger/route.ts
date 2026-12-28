import { NextRequest, NextResponse } from "next/server";
import { REGION_MAP } from "@/lib/regions";
import { querySartransBatch, SartransItem } from "@/lib/sartrans";
import { getServiceSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CHUNK_NPSN_SIZE = 100; // 10 batches x 10 NPSN per chunk (~10-15s)

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase belum dikonfigurasi." }, { status: 500 });
  }

  try {
    const body = await req.json();
    const password = String(body.password ?? "");
    const expectedPassword = process.env.TRIGGER_PASSWORD || "1fp2026";
    if (password !== expectedPassword) {
      return NextResponse.json(
        { error: "Password trigger salah." },
        { status: 401 }
      );
    }

    const region = String(body.region ?? "");
    const mode = String(body.mode ?? "chunk");
    const cursor = Math.max(0, Number(body.cursor ?? 0));

    if (mode === "cloud") {
      const ghToken = process.env.GITHUB_TOKEN;
      const ghRepo = process.env.GITHUB_REPO;
      if (!ghToken || !ghRepo) {
        return NextResponse.json(
          { error: "GITHUB_TOKEN / GITHUB_REPO belum diatur." },
          { status: 400 }
        );
      }

      const ghRes = await fetch(
        `https://api.github.com/repos/${ghRepo}/actions/workflows/track-ifp.yml/dispatches`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: "application/vnd.github+json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ref: "main",
            inputs: { region },
          }),
        }
      );

      if (!ghRes.ok) {
        const errText = await ghRes.text();
        throw new Error(`GitHub Actions dispatch gagal (${ghRes.status}): ${errText}`);
      }

      try {
        const sb = getServiceSupabase();
        await sb.from("tracking_jobs").insert({
          region_slug: region,
          status: "dispatched",
          message: `Trigger cloud dikirim ke GitHub Actions (${region})`,
          started_at: new Date().toISOString(),
        });
      } catch {
        // Non-fatal if job log fails
      }

      return NextResponse.json({
        ok: true,
        mode: "cloud",
        message: `Job cloud untuk ${region} sudah dikirim ke GitHub Actions. Anda boleh menutup browser HP sekarang.`,
      });
    }

    if (!REGION_MAP[region]) {
      return NextResponse.json({ error: "Wilayah tidak valid" }, { status: 400 });
    }

    const supabase = getServiceSupabase();

    // ONLY fetch schools that are NOT yet delivered (skip is_delivered = true!)
    const { data: pendingSchools, count, error: qErr } = await supabase
      .from("schools")
      .select(
        "npsn, region_name, nama_sekolah, kecamatan, has_shipment, is_delivered, status_terakhir, lokasi_terakhir, jumlah_resi",
        { count: "exact" }
      )
      .eq("region_slug", region)
      .eq("is_kemendikbud", true)
      .eq("is_delivered", false)
      .order("npsn", { ascending: true })
      .range(cursor, cursor + CHUNK_NPSN_SIZE - 1);

    if (qErr) throw qErr;

    const totalPending = count ?? 0;
    const prevByNpsn = new Map((pendingSchools ?? []).map((s) => [s.npsn, s]));
    const npsnSlice = (pendingSchools ?? []).map((s) => s.npsn);

    if (npsnSlice.length === 0) {
      return NextResponse.json({
        ok: true,
        done: true,
        nextCursor: totalPending,
        totalPending,
        processedInChunk: 0,
        foundInChunk: 0,
        newlyDelivered: 0,
      });
    }

    const foundItems: SartransItem[] = [];
    for (let i = 0; i < npsnSlice.length; i += 10) {
      await sleep(450);
      try {
        const items = await querySartransBatch(npsnSlice.slice(i, i + 10), "2026");
        foundItems.push(...items);
      } catch {
        // Skip transient rate-limit error on a single sub-batch
      }
    }

    // Also refresh known non-delivered resi for these pending NPSNs directly by no_resi
    const foundResiSet = new Set(foundItems.map((x) => x.no_resi));
    const { data: knownResiRows } = await supabase
      .from("shipments")
      .select("no_resi")
      .in("npsn", npsnSlice)
      .eq("is_delivered", false);

    const missingResi = (knownResiRows ?? [])
      .map((r) => r.no_resi)
      .filter((r) => !foundResiSet.has(r));

    for (let i = 0; i < missingResi.length; i += 10) {
      await sleep(450);
      try {
        const items = await querySartransBatch(missingResi.slice(i, i + 10), "2026");
        foundItems.push(...items);
      } catch {
        // Ignore transient failure
      }
    }

    // Group by NPSN and upsert into shipments & schools
    const byNpsn = new Map<string, SartransItem[]>();
    const dedupShipments = new Map<string, SartransItem>();
    for (const item of foundItems) {
      dedupShipments.set(item.no_resi, item);
    }

    for (const item of dedupShipments.values()) {
      const arr = byNpsn.get(item.npsn) ?? [];
      arr.push(item);
      byNpsn.set(item.npsn, arr);
    }

    const nowIso = new Date().toISOString();
    if (dedupShipments.size > 0) {
      const shipmentPayload = Array.from(dedupShipments.values()).map((it) => ({
        no_resi: it.no_resi,
        npsn: it.npsn,
        region_slug: region,
        tanggal_order: it.tanggal_order,
        penerima_sartrans: it.penerima_sartrans,
        waktu_terakhir: it.waktu_terakhir,
        status_terakhir: it.status_terakhir,
        lokasi_terakhir: it.lokasi_terakhir,
        total_event: it.total_event,
        alamat_sartrans: it.alamat_sartrans,
        is_delivered: it.is_delivered,
        events: it.events,
        updated_at: nowIso,
      }));
      await supabase.from("shipments").upsert(shipmentPayload, { onConflict: "no_resi" });
    }

    let newlyDelivered = 0;
    const batchId = `chk_${Date.now()}`;
    const changesPayload: Array<Record<string, unknown>> = [];
    const schoolUpdates = [];
    for (const [npsn, items] of byNpsn.entries()) {
      items.sort((a, b) => a.waktu_terakhir.localeCompare(b.waktu_terakhir));
      const latest = items[items.length - 1];
      const allDelivered = items.every((i) => i.is_delivered);
      if (allDelivered) newlyDelivered++;

      const prev = prevByNpsn.get(npsn);
      if (prev) {
        let changeType: string | null = null;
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
            region_slug: region,
            region_name: prev.region_name || REGION_MAP[region].name,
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
            source: "trigger_chunk",
          });
        }
      }

      schoolUpdates.push({
        npsn,
        has_shipment: true,
        is_delivered: allDelivered,
        jumlah_resi: items.length,
        daftar_resi: items.map((i) => i.no_resi).join(";"),
        tanggal_order: items[0].tanggal_order,
        waktu_terakhir: latest.waktu_terakhir,
        status_terakhir: latest.status_terakhir,
        lokasi_terakhir: latest.lokasi_terakhir,
        last_checked_at: nowIso,
        updated_at: nowIso,
      });
    }

    if (changesPayload.length > 0) {
      await supabase.from("tracking_changes").insert(changesPayload);
    }

    for (const u of schoolUpdates) {
      await supabase
        .from("schools")
        .update({
          has_shipment: u.has_shipment,
          is_delivered: u.is_delivered,
          jumlah_resi: u.jumlah_resi,
          daftar_resi: u.daftar_resi,
          tanggal_order: u.tanggal_order,
          waktu_terakhir: u.waktu_terakhir,
          status_terakhir: u.status_terakhir,
          lokasi_terakhir: u.lokasi_terakhir,
          last_checked_at: u.last_checked_at,
          updated_at: u.updated_at,
        })
        .eq("npsn", u.npsn);
    }

    const nextCursor = cursor + npsnSlice.length;
    const done = nextCursor >= totalPending;

    if (done) {
      try {
        await supabase.from("tracking_jobs").insert({
          region_slug: region,
          status: "completed",
          total_pending: totalPending,
          processed_count: nextCursor,
          found_count: dedupShipments.size,
          newly_delivered: newlyDelivered,
          message: `Selesai cek ${nextCursor} sekolah belum delivered (${changesPayload.length} perubahan dicatat)`,
          started_at: nowIso,
          finished_at: new Date().toISOString(),
        });
      } catch {
        // Non-fatal
      }
    }

    return NextResponse.json({
      ok: true,
      done,
      nextCursor,
      totalPending,
      processedInChunk: npsnSlice.length,
      foundInChunk: dedupShipments.size,
      newlyDelivered,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal menjalankan trigger" },
      { status: 500 }
    );
  }
}
