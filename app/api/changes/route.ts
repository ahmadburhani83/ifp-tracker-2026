import { NextRequest, NextResponse } from "next/server";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ changes: [] });
  }

  const region = req.nextUrl.searchParams.get("region") || "all";
  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 50)));

  try {
    const sb = getPublicSupabase();
    let q = sb
      .from("tracking_changes")
      .select(
        "id, batch_id, region_slug, region_name, npsn, nama_sekolah, kecamatan, change_type, jumlah_unit, old_status, new_status, old_lokasi, new_lokasi, waktu_terakhir, source, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(limit);

    if (region !== "all") {
      q = q.eq("region_slug", region);
    }

    const { data, error } = await q;
    if (error) throw error;

    return NextResponse.json({ changes: data || [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat histori perubahan" },
      { status: 500 }
    );
  }
}
