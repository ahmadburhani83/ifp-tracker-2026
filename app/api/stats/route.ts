import { NextResponse } from "next/server";
import { REGIONS } from "@/lib/regions";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const cloudTriggerEnabled = Boolean(
    process.env.GITHUB_TOKEN && process.env.GITHUB_REPO
  );

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      cloudTriggerEnabled,
      regions: REGIONS.map((r) => ({
        slug: r.slug,
        name: r.name,
        shortName: r.shortName,
        totalSchools: 0,
        activeSchools: 0,
        deliveredSchools: 0,
        inProgressSchools: 0,
        pendingCheckSchools: 0,
        totalResi: 0,
        deliveredUnits: 0,
        inProgressUnits: 0,
        lastUpdated: null,
      })),
    });
  }

  try {
    const sb = getPublicSupabase();
    const { data, error } = await sb.rpc("get_region_summaries");
    if (error) throw error;

    const bySlug = Object.fromEntries(
      ((data as Array<Record<string, unknown>>) || []).map((d) => [d.region_slug, d])
    );

    const regions = REGIONS.map((r) => {
      const row = bySlug[r.slug];
      return {
        slug: r.slug,
        name: r.name,
        shortName: r.shortName,
        totalSchools: Number(row?.total_schools ?? 0),
        activeSchools: Number(row?.active_schools ?? 0),
        deliveredSchools: Number(row?.delivered_schools ?? 0),
        inProgressSchools: Number(row?.in_transit_schools ?? 0),
        pendingCheckSchools: Number(row?.pending_check_schools ?? 0),
        totalResi: Number(row?.total_resi ?? 0),
        deliveredUnits: Number(row?.delivered_units ?? 0),
        inProgressUnits: Number(row?.in_transit_units ?? 0),
        lastUpdated: (row?.last_updated as string) ?? null,
      };
    });

    return NextResponse.json({
      configured: true,
      cloudTriggerEnabled,
      regions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat statistik" },
      { status: 500 }
    );
  }
}
