import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const JENJANG_SLOTS = [
  "SMA,SMK,SLB,SPK SMA",
  "SMP,SPK SMP",
  "SD,SPK SD",
  "SPS,TPA",
  "KB,SPK KB",
  "TK,SPK TK",
];

async function handleCron(req: NextRequest) {
  const keyParam = req.nextUrl.searchParams.get("key") || "";
  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const providedKey = keyParam || bearer;
  const expectedKey =
    process.env.CRON_SECRET || process.env.TRIGGER_PASSWORD || "1fp2026";

  if (providedKey !== expectedKey) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ghToken = process.env.GITHUB_TOKEN;
  const ghRepo = process.env.GITHUB_REPO;
  if (!ghToken || !ghRepo) {
    return NextResponse.json(
      { error: "GITHUB_TOKEN / GITHUB_REPO belum diatur di Vercel." },
      { status: 500 }
    );
  }

  const region = req.nextUrl.searchParams.get("region") || "all";
  const autoMode = req.nextUrl.searchParams.get("auto") || "";
  let jenjang = (req.nextUrl.searchParams.get("jenjang") || "all").trim();
  if (autoMode === "15m" && jenjang === "all") {
    const slotIdx = Math.round(Date.now() / (15 * 60 * 1000)) % JENJANG_SLOTS.length;
    jenjang = JENJANG_SLOTS[slotIdx];
  }

  try {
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
          inputs: { region, jenjang },
        }),
      }
    );

    if (!ghRes.ok) {
      const errText = await ghRes.text();
      return NextResponse.json(
        { error: `GitHub Actions dispatch gagal (${ghRes.status}): ${errText}` },
        { status: 502 }
      );
    }

    if (isSupabaseConfigured()) {
      try {
        const sb = getServiceSupabase();
        await sb.from("tracking_jobs").insert({
          region_slug: region,
          status: "dispatched",
          message: `Trigger cron-job.org dikirim ke GitHub Actions (${region}${jenjang !== "all" ? ` · ${jenjang}` : ""})`,
          started_at: new Date().toISOString(),
        });
      } catch {
        // Non-fatal
      }
    }

    return NextResponse.json({
      ok: true,
      mode: "cron",
      region,
      jenjang,
      dispatchedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memicu cron" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
