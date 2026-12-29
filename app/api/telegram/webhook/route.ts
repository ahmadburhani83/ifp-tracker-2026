import { NextRequest, NextResponse } from "next/server";
import { REGIONS, RegionDef } from "@/lib/regions";
import { getPublicSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const APP_URL = (process.env.APP_URL || "https://ifp-tracker-2026.vercel.app").replace(/\/$/, "");

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parseDateArg(raw: string): string | null {
  const s = raw.trim();
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    const yyyy = ymd[1];
    const mm = ymd[2].padStart(2, "0");
    const dd = ymd[3].padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

function matchRegions(query: string): RegionDef[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q || q === "semua" || q === "all") return REGIONS;

  const exactSlug = REGIONS.find((r) => r.slug === q || r.slug === q.replace(/\s+/g, "_"));
  if (exactSlug) return [exactSlug];

  if (q === "mojokerto") {
    return REGIONS.filter((r) => r.slug.includes("mojokerto"));
  }

  return REGIONS.filter((r) => {
    const hay = `${r.slug} ${r.name} ${r.shortName}`.toLowerCase();
    return hay.includes(q);
  });
}

function formatIndoDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString("id-ID", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

async function sendTelegramReply(chatId: number | string, text: string, replyTo?: number) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { sent: false, reason: "missing_token" };
  let res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(replyTo ? { reply_to_message_id: replyTo } : {}),
    }),
  });
  let json = await res.json().catch(() => ({}));
  if (!res.ok && replyTo) {
    res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    json = await res.json().catch(() => ({}));
  }
  return { sent: Boolean(json?.ok), status: res.status, description: json?.description };
}

export async function POST(req: NextRequest) {
  try {
    const update = await req.json();
    const msg = update?.message || update?.edited_message;
    const text = String(msg?.text || "").trim();
    const chatId = msg?.chat?.id;
    const messageId = msg?.message_id;

    if (!chatId || !text) {
      return NextResponse.json({ ok: true });
    }

    // Strip @botname from commands like /rekap@MyBot
    const cleaned = text.replace(/^(\/[a-zA-Z0-9_]+)@[a-zA-Z0-9_]+/, "$1").trim();

    if (/^\/(start|help)\b/i.test(cleaned)) {
      await sendTelegramReply(
        chatId,
        [
          "🤖 <b>Bot Rekap IFP 2026</b>",
          "",
          "Ketik perintah:",
          "<code>/rekap &lt;wilayah&gt; &lt;DD-MM-YYYY&gt;</code>",
          "",
          "Contoh:",
          "• <code>/rekap jombang 29-12-2026</code>",
          "• <code>/rekap kab mojokerto 28-12-2026</code>",
          "• <code>/rekap surabaya</code> (hari ini)",
          "• <code>/rekap semua 29-12-2026</code>",
        ].join("\n"),
        messageId
      );
      return NextResponse.json({ ok: true });
    }

    const rekapMatch = cleaned.match(/^\/rekap(?:\s+(.*))?$/i);
    if (!rekapMatch) {
      return NextResponse.json({ ok: true });
    }

    const argsRaw = (rekapMatch[1] || "").trim();
    if (!argsRaw) {
      await sendTelegramReply(
        chatId,
        "Format: <code>/rekap jombang 29-12-2026</code>\nAtau <code>/rekap semua 29-12-2026</code>",
        messageId
      );
      return NextResponse.json({ ok: true });
    }

    const tokens = argsRaw.split(/\s+/);
    let targetDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
    const lastTokenDate = parseDateArg(tokens[tokens.length - 1]);
    let regionQuery = argsRaw;
    if (lastTokenDate) {
      targetDate = lastTokenDate;
      regionQuery = tokens.slice(0, -1).join(" ").trim();
    }

    const matchedRegions = matchRegions(regionQuery || "semua");
    if (matchedRegions.length === 0) {
      await sendTelegramReply(
        chatId,
        `Wilayah "<b>${escapeHtml(regionQuery)}</b>" tidak ditemukan.\nPilihan: jombang, kab mojokerto, kota mojokerto, lamongan, bojonegoro, sidoarjo, surabaya, gresik, atau semua.`,
        messageId
      );
      return NextResponse.json({ ok: true });
    }

    if (!isSupabaseConfigured()) {
      await sendTelegramReply(chatId, "Supabase belum dikonfigurasi.", messageId);
      return NextResponse.json({ ok: true });
    }

    const sb = getPublicSupabase();
    const slugs = matchedRegions.map((r) => r.slug);
    const rows: Array<{
      region_slug: string;
      is_delivered: boolean;
      jumlah_resi: number;
      delivered_resi: number;
      status_terakhir: string;
    }> = [];

    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await sb
        .from("schools")
        .select("region_slug, is_delivered, jumlah_resi, delivered_resi, status_terakhir")
        .in("region_slug", slugs)
        .eq("is_kemendikbud", true)
        .eq("has_shipment", true)
        .like("waktu_terakhir", `${targetDate}%`)
        .range(from, from + 999);

      if (error) throw error;
      if (!data || data.length === 0) break;
      rows.push(
        ...data.map((d) => ({
          region_slug: String(d.region_slug),
          is_delivered: Boolean(d.is_delivered),
          jumlah_resi: Number(d.jumlah_resi || 0),
          delivered_resi: Number(d.delivered_resi || 0),
          status_terakhir: String(d.status_terakhir || ""),
        }))
      );
      if (data.length < 1000) break;
    }

    const lines = [
      `📊 <b>REKAP IFP 2026</b>`,
      `Tanggal SarTrans : ${formatIndoDate(targetDate)}`,
    ];

    for (const r of matchedRegions) {
      const regRows = rows.filter((x) => x.region_slug === r.slug);
      const totalSchools = regRows.length;
      const totalUnits = regRows.reduce((a, b) => a + b.jumlah_resi, 0);

      const delivRows = regRows.filter((x) => x.is_delivered);
      const delivUnits = delivRows.reduce((a, b) => a + b.jumlah_resi, 0);

      const partialRows = regRows.filter(
        (x) => !x.is_delivered && x.status_terakhir.toUpperCase().startsWith("DELIVERED")
      );
      const partialMissingUnits = partialRows.reduce(
        (a, b) => a + Math.max(0, b.jumlah_resi - b.delivered_resi),
        0
      );

      const transitRows = regRows.filter((x) => !x.is_delivered);
      const transitUnits = transitRows.reduce((a, b) => a + b.jumlah_resi, 0);

      lines.push("", `<b>${escapeHtml(r.name)}</b>`, "----------------------------------");
      if (totalSchools === 0) {
        lines.push(
          `Belum ada update SarTrans di tanggal ini.`,
          `<a href="${APP_URL}/wilayah/${r.slug}">Buka ${escapeHtml(r.shortName)}</a>`
        );
      } else {
        lines.push(
          `<a href="${APP_URL}/wilayah/${r.slug}?tab=active&date=${targetDate}">Total Update</a> : ${totalSchools} sekolah (${totalUnits} unit)`,
          `<a href="${APP_URL}/wilayah/${r.slug}?tab=delivered&date=${targetDate}">DELIVERED</a> : ${delivRows.length} sekolah (${delivUnits} unit)`
        );
        if (partialRows.length > 0) {
          lines.push(
            `<a href="${APP_URL}/wilayah/${r.slug}?tab=partial&date=${targetDate}">DELIVERED (kurang)</a> : ${partialRows.length} sekolah (kurang ${partialMissingUnits} unit)`
          );
        }
        if (transitRows.length > 0) {
          lines.push(
            `<a href="${APP_URL}/wilayah/${r.slug}?tab=transit&date=${targetDate}">Proses</a> : ${transitRows.length} sekolah (${transitUnits} unit)`
          );
        }
      }
    }

    const tgResult = await sendTelegramReply(chatId, lines.join("\n"), messageId);
    return NextResponse.json({
      ok: true,
      hasToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      rowsCount: rows.length,
      tgResult,
    });
  } catch (err) {
    console.error("Telegram webhook error:", err);
    return NextResponse.json({ ok: true });
  }
}
