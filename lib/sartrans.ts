export interface SartransEvent {
  waktu: string;
  proses: string;
  lokasi: string;
}

export interface SartransItem {
  npsn: string;
  no_resi: string;
  tanggal_order: string;
  penerima_sartrans: string;
  alamat_sartrans: string;
  waktu_terakhir: string;
  status_terakhir: string;
  lokasi_terakhir: string;
  total_event: number;
  is_delivered: boolean;
  events: SartransEvent[];
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractField(block: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<strong>\\s*${escaped}\\s*</strong>\\s*([\\s\\S]*?)</p>`, "i");
  const m = block.match(re);
  if (!m) return "";
  return decodeHtml(m[1].replace(/<[^>]+>/g, " "));
}

function parseTableRows(block: string): Array<[string, string, string]> {
  const tbodyMatch = block.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) return [];
  const rows: Array<[string, string, string]> = [];
  const trRe = /<tr>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRe.exec(tbodyMatch[1])) !== null) {
    const tdRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const cells: string[] = [];
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRe.exec(trMatch[1])) !== null) {
      cells.push(decodeHtml(tdMatch[1].replace(/<[^>]+>/g, " ")));
    }
    if (cells.length >= 3) {
      rows.push([cells[0], cells[1], cells[2]]);
    }
  }
  return rows;
}

export async function querySartransBatch(
  trackingNumbers: string[],
  year = "2026"
): Promise<SartransItem[]> {
  if (trackingNumbers.length === 0) return [];
  const body = new URLSearchParams({
    year,
    track: trackingNumbers.join(","),
    submit: "LACAK/TRACK",
  });

  const res = await fetch("https://sartrans.co.id/track", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0",
    },
    body: body.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`SarTrans HTTP ${res.status}`);
  }

  const html = await res.text();
  if (!html.includes("Hasil Pelacakan")) {
    throw new Error("Respons SarTrans tidak lengkap (kemungkinan rate limit)");
  }

  const panes = html.split(/<div\s+role="tabpanel"[^>]*>/i).slice(1);
  const results: SartransItem[] = [];

  for (const pane of panes) {
    const no_resi = extractField(pane, "No. Resi :");
    const npsn = extractField(pane, "Referensi/NPSN :");
    const tanggal_order = extractField(pane, "Tanggal :");
    const penerima_sartrans = extractField(pane, "Penerima :");
    const alamat_sartrans = extractField(pane, "Alamat Penerima :");
    const events = parseTableRows(pane);
    if (!no_resi || events.length === 0) continue;

    const last = events[events.length - 1];
    const status_terakhir = last[1];
    results.push({
      npsn,
      no_resi,
      tanggal_order,
      penerima_sartrans,
      alamat_sartrans,
      waktu_terakhir: last[0],
      status_terakhir,
      lokasi_terakhir: last[2],
      total_event: events.length,
      is_delivered: status_terakhir.toUpperCase().startsWith("DELIVERED"),
      events: events.map(([waktu, proses, lokasi]) => ({ waktu, proses, lokasi })),
    });
  }

  return results;
}
