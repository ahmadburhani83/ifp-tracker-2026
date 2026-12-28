import { NextRequest, NextResponse } from "next/server";
import { querySartransBatch } from "@/lib/sartrans";
import { getPublicSupabase, getServiceSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const npsn = (req.nextUrl.searchParams.get("npsn") || "").trim();
  if (!npsn) {
    return NextResponse.json({ error: "Parameter npsn wajib diisi" }, { status: 400 });
  }

  try {
    let rows: Array<Record<string, unknown>> = [];
    if (isSupabaseConfigured()) {
      const sb = getPublicSupabase();
      const { data, error } = await sb
        .from("shipments")
        .select(
          "no_resi,npsn,region_slug,tanggal_order,penerima_sartrans,alamat_sartrans,waktu_terakhir,status_terakhir,lokasi_terakhir,total_event,is_delivered,events"
        )
        .eq("npsn", npsn)
        .order("no_resi", { ascending: true });

      if (!error && data) {
        rows = data;
      }
    }

    const needsFetch =
      rows.length === 0 ||
      rows.some((r) => !Array.isArray(r.events) || r.events.length === 0);

    if (needsFetch) {
      const liveItems = await querySartransBatch([npsn], "2026");
      if (liveItems.length > 0) {
        const regionSlug =
          (rows[0]?.region_slug as string | undefined) || "";
        const nowIso = new Date().toISOString();

        if (isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
          try {
            const svc = getServiceSupabase();
            const payload = liveItems.map((it) => ({
              no_resi: it.no_resi,
              npsn: it.npsn || npsn,
              ...(regionSlug ? { region_slug: regionSlug } : {}),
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
            await svc.from("shipments").upsert(payload, { onConflict: "no_resi" });

            // Sync schools summary from full shipments set for this NPSN
            const { data: allForNpsn } = await svc
              .from("shipments")
              .select("no_resi,tanggal_order,waktu_terakhir,status_terakhir,lokasi_terakhir,is_delivered")
              .eq("npsn", npsn)
              .order("no_resi", { ascending: true });
            if (allForNpsn && allForNpsn.length > 0) {
              const sortedByTime = [...allForNpsn].sort((a, b) =>
                String(a.waktu_terakhir || "").localeCompare(String(b.waktu_terakhir || ""))
              );
              const latest = sortedByTime[sortedByTime.length - 1];
              await svc
                .from("schools")
                .update({
                  has_shipment: true,
                  is_delivered: allForNpsn.every((x) => Boolean(x.is_delivered)),
                  jumlah_resi: allForNpsn.length,
                  delivered_resi: allForNpsn.filter((x) => Boolean(x.is_delivered)).length,
                  daftar_resi: allForNpsn.map((x) => x.no_resi).join(";"),
                  tanggal_order: allForNpsn[0].tanggal_order || "",
                  waktu_terakhir: latest.waktu_terakhir || "",
                  status_terakhir: latest.status_terakhir || "",
                  lokasi_terakhir: latest.lokasi_terakhir || "",
                  updated_at: nowIso,
                })
                .eq("npsn", npsn);
            }
          } catch {
            // Non-fatal if cache write fails
          }
        }

        return NextResponse.json({
          source: "sartrans_live",
          shipments: liveItems,
        });
      }
    }

    return NextResponse.json({
      source: "supabase",
      shipments: rows,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat riwayat resi" },
      { status: 500 }
    );
  }
}
