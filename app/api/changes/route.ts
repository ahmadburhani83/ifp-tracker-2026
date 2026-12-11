import { NextRequest, NextResponse } from "next/server";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ changes: [], jobs: [] });
  }

  const region = req.nextUrl.searchParams.get("region") || "all";
  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 50)));

  try {
    const sb = getPublicSupabase();
    let cq = sb
      .from("tracking_changes")
      .select(
        "id, batch_id, region_slug, region_name, npsn, nama_sekolah, kecamatan, change_type, jumlah_unit, old_status, new_status, old_lokasi, new_lokasi, waktu_terakhir, source, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(limit);

    let jq = sb
      .from("tracking_jobs")
      .select(
        "id, region_slug, status, total_pending, processed_count, found_count, newly_delivered, message, started_at, finished_at"
      )
      .order("started_at", { ascending: false })
      .limit(30);

    if (region !== "all") {
      cq = cq.eq("region_slug", region);
      jq = jq.in("region_slug", [region, "all"]);
    }

    const [changesRes, jobsRes] = await Promise.all([cq, jq]);
    if (changesRes.error) throw changesRes.error;
    if (jobsRes.error) throw jobsRes.error;

    return NextResponse.json({
      changes: changesRes.data || [],
      jobs: jobsRes.data || [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat histori perubahan" },
      { status: 500 }
    );
  }
}
