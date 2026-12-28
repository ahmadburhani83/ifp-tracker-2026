import { NextResponse } from "next/server";
import { REGIONS } from "@/lib/regions";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export interface DateBucketStat {
  activeSchools: number;
  deliveredSchools: number;
  inProgressSchools: number;
  partialSchools: number;
  partialMissingUnits: number;
  totalResi: number;
  deliveredUnits: number;
  inProgressUnits: number;
}

export async function GET() {
  const cloudTriggerEnabled = Boolean(
    process.env.GITHUB_TOKEN && process.env.GITHUB_REPO
  );

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      cloudTriggerEnabled,
      dates: [],
      byDate: {},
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

    // Fetch active Kemendikbud schools to compute per-date & partial-delivered breakdown
    const byDate: Record<string, Record<string, DateBucketStat>> = {};
    const partialByRegion: Record<string, { schools: number; missingUnits: number }> = {};
    const dateSet = new Set<string>();

    for (let from = 0; from < 15000; from += 1000) {
      const { data: activeRows, error: activeErr } = await sb
        .from("schools")
        .select("region_slug, is_delivered, jumlah_resi, delivered_resi, status_terakhir, waktu_terakhir")
        .eq("is_kemendikbud", true)
        .eq("has_shipment", true)
        .range(from, from + 999);

      if (activeErr || !activeRows || activeRows.length === 0) break;

      for (const row of activeRows) {
        const units = Number(row.jumlah_resi || 0);
        const delivResi = Number(row.delivered_resi || 0);
        const isPartial =
          !row.is_delivered &&
          String(row.status_terakhir || "").toUpperCase().startsWith("DELIVERED");
        const missing = isPartial ? Math.max(0, units - delivResi) : 0;

        if (isPartial) {
          if (!partialByRegion[row.region_slug]) {
            partialByRegion[row.region_slug] = { schools: 0, missingUnits: 0 };
          }
          partialByRegion[row.region_slug].schools += 1;
          partialByRegion[row.region_slug].missingUnits += missing;
        }

        const dt = String(row.waktu_terakhir || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
        dateSet.add(dt);
        if (!byDate[dt]) byDate[dt] = {};
        if (!byDate[dt][row.region_slug]) {
          byDate[dt][row.region_slug] = {
            activeSchools: 0,
            deliveredSchools: 0,
            inProgressSchools: 0,
            partialSchools: 0,
            partialMissingUnits: 0,
            totalResi: 0,
            deliveredUnits: 0,
            inProgressUnits: 0,
          };
        }
        const bucket = byDate[dt][row.region_slug];
        bucket.activeSchools += 1;
        bucket.totalResi += units;
        if (row.is_delivered) {
          bucket.deliveredSchools += 1;
          bucket.deliveredUnits += units;
        } else {
          bucket.inProgressSchools += 1;
          bucket.inProgressUnits += units;
          if (isPartial) {
            bucket.partialSchools += 1;
            bucket.partialMissingUnits += missing;
          }
        }
      }

      if (activeRows.length < 1000) break;
    }

    const regionsWithPartial = regions.map((r) => ({
      ...r,
      partialSchools: partialByRegion[r.slug]?.schools ?? 0,
      partialMissingUnits: partialByRegion[r.slug]?.missingUnits ?? 0,
    }));

    const dates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));

    return NextResponse.json({
      configured: true,
      cloudTriggerEnabled,
      regions: regionsWithPartial,
      dates,
      byDate,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat statistik" },
      { status: 500 }
    );
  }
}
