import { NextRequest, NextResponse } from "next/server";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase belum dikonfigurasi" }, { status: 400 });
  }

  const region = req.nextUrl.searchParams.get("region") || "kab_mojokerto";
  const filter = req.nextUrl.searchParams.get("filter") || "active";
  const date = req.nextUrl.searchParams.get("date") || "ALL";
  const sb = getPublicSupabase();

  let query = sb
    .from("schools")
    .select(
      "npsn,nama_sekolah,bentuk,status_sekolah,kecamatan,alamat,lintang,bujur,google_maps,jumlah_resi,daftar_resi,tanggal_order,waktu_terakhir,status_terakhir,lokasi_terakhir,is_delivered"
    )
    .eq("region_slug", region)
    .eq("is_kemendikbud", true)
    .order("kecamatan", { ascending: true })
    .order("nama_sekolah", { ascending: true })
    .limit(5000);

  if (filter === "active") query = query.eq("has_shipment", true);
  else if (filter === "delivered") query = query.eq("is_delivered", true);
  else if (filter === "transit") query = query.eq("has_shipment", true).eq("is_delivered", false);
  if (date !== "ALL" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    query = query.like("waktu_terakhir", `${date}%`);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const headers = [
    "npsn",
    "nama_sekolah",
    "bentuk",
    "status_sekolah",
    "kecamatan",
    "alamat",
    "lintang",
    "bujur",
    "google_maps",
    "jumlah_resi",
    "daftar_resi",
    "tanggal_order",
    "waktu_terakhir",
    "status_terakhir",
    "lokasi_terakhir",
  ];

  const lines = [headers.join(",")];
  for (const row of data || []) {
    lines.push(headers.map((h) => csvCell((row as Record<string, unknown>)[h])).join(","));
  }

  const csvBody = "\uFEFF" + lines.join("\r\n");
  return new NextResponse(csvBody, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ifp_${region}_${filter}_2026.csv"`,
    },
  });
}
