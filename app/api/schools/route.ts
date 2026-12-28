import { NextRequest, NextResponse } from "next/server";
import { REGION_MAP } from "@/lib/regions";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const region = req.nextUrl.searchParams.get("region") || "";
  if (!REGION_MAP[region]) {
    return NextResponse.json({ error: "Wilayah tidak valid" }, { status: 400 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ schools: [], configured: false });
  }

  try {
    const sb = getPublicSupabase();
    const allRows: Array<Record<string, unknown>> = [];
    let from = 0;
    const pageSize = 1000;

    while (true) {
      const { data, error } = await sb
        .from("schools")
        .select(
          "npsn,nama_sekolah,bentuk,status_sekolah,kecamatan,alamat,lintang,bujur,google_maps,is_delivered,has_shipment,jumlah_resi,delivered_resi,daftar_resi,tanggal_order,waktu_terakhir,status_terakhir,lokasi_terakhir"
        )
        .eq("region_slug", region)
        .eq("is_kemendikbud", true)
        .order("has_shipment", { ascending: false })
        .order("is_delivered", { ascending: false })
        .order("kecamatan", { ascending: true })
        .order("nama_sekolah", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    return NextResponse.json({
      configured: true,
      cloudTriggerEnabled: Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO),
      schools: allRows,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat daftar sekolah" },
      { status: 500 }
    );
  }
}
