import { NextResponse } from "next/server";
import { REGIONS } from "@/lib/regions";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      githubEnabled: Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO),
      regions: REGIONS.map((r) => ({
        region_slug: r.slug,
        region_name: r.name,
        total_schools: 0,
        active_schools: 0,
        delivered_schools: 0,
        in_transit_schools: 0,
        pending_check_schools: 0,
        total_resi: 0,
        delivered_units: 0,
        in_transit_units: 0,
        last_updated: null,
      })),
    });
  }

  try {
    const sb = getPublicSupabase();
    const { data, error } = await sb.rpc("get_region_summaries");
    if (error) throw error;

    const bySlug = Object.fromEntries((data || []).map((d: Record<string, unknown>) => [d.region_slug, d]));
    const regions = REGIONS.map((r) => {
      const row = bySlug[r.slug] as Record<string, unknown> | undefined;
      return {
        region_slug: r.slug,
        region_name: r.name,
        total_schools: Number(row?.total_schools ?? 0),
        active_schools: Number(row?.active_schools ?? 0),
        delivered_schools: Number(row?.delivered_schools ?? 0),
        in_transit_schools: Number(row?.in_transit_schools ?? 0),
        pending_check_schools: Number(row?.pending_check_schools ?? 0),
        total_resi: Number(row?.total_resi ?? 0),
        delivered_units: Number(row?.delivered_units ?? 0),
        in_transit_units: Number(row?.in_transit_units ?? 0),
        last_updated: (row?.last_updated as string) ?? null,
      };
    });

    return NextResponse.json({
      configured: true,
      githubEnabled: Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO),
      regions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data wilayah" },
      { status: 500 }
    );
  }
}
