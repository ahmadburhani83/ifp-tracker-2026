import { notFound } from "next/navigation";
import RegionClient from "@/components/RegionClient";
import { SchoolRow } from "@/components/RegionMap";
import { REGION_MAP } from "@/lib/regions";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function RegionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const region = REGION_MAP[slug];
  if (!region) notFound();

  const configured = isSupabaseConfigured();
  const githubEnabled = Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);
  let schools: SchoolRow[] = [];

  if (configured) {
    try {
      const sb = getPublicSupabase();
      // Fetch in pages of 1000 (Supabase default max row limit per query)
      const all: SchoolRow[] = [];
      for (let from = 0; from < 6000; from += 1000) {
        const { data, error } = await sb
          .from("schools")
          .select(
            "npsn,region_slug,nama_sekolah,bentuk,status_sekolah,kecamatan,alamat,lintang,bujur,google_maps,is_delivered,has_shipment,jumlah_resi,delivered_resi,daftar_resi,tanggal_order,waktu_terakhir,status_terakhir,lokasi_terakhir"
          )
          .eq("region_slug", slug)
          .eq("is_kemendikbud", true)
          .order("has_shipment", { ascending: false })
          .order("is_delivered", { ascending: false })
          .order("kecamatan", { ascending: true })
          .order("nama_sekolah", { ascending: true })
          .range(from, from + 999);

        if (error || !data || data.length === 0) break;
        all.push(...(data as SchoolRow[]));
        if (data.length < 1000) break;
      }
      schools = all;
    } catch {
      schools = [];
    }
  }

  return (
    <RegionClient
      region={region}
      initialSchools={schools}
      configured={configured}
      githubEnabled={githubEnabled}
    />
  );
}
