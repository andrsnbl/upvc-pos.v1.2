import type { Sale } from "./types";

const BULAN: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, Mei: 4, Jun: 5, Jul: 6, Agu: 7, Sep: 8, Okt: 9, Nov: 10, Des: 11 };

/** Waktu transaksi: dari createdAt, atau dari label tanggal ("12 Des 2026 09:15") pada data lama. */
export function saleTime(s: Pick<Sale, "createdAt" | "date">): Date | null {
  if (s.createdAt) {
    const d = new Date(s.createdAt);
    if (!isNaN(d.getTime())) return d;
  }
  const m = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})(?: (\d{1,2})[:.](\d{2}))?$/.exec((s.date || "").trim());
  if (m && m[2] in BULAN) {
    return new Date(Number(m[3]), BULAN[m[2]], Number(m[1]), Number(m[4] || 0), Number(m[5] || 0));
  }
  return null;
}

export type Period = "today" | "week" | "month";

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Rentang [from, to) periode ini dan periode pembanding sebelumnya. */
export function periodRanges(period: Period, now: Date) {
  const today = startOfDay(now);
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (period === "today") {
    const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    return { cur: [today, tomorrow] as const, prev: [y, today] as const, label: "kemarin" };
  }
  if (period === "week") {
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
    const pFrom = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13);
    return { cur: [from, tomorrow] as const, prev: [pFrom, from] as const, label: "7 hari sebelumnya" };
  }
  const from = new Date(today.getFullYear(), today.getMonth(), 1);
  const pFrom = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return { cur: [from, tomorrow] as const, prev: [pFrom, from] as const, label: "bulan lalu" };
}

const inRange = (t: Date | null, r: readonly [Date, Date]) => !!t && t >= r[0] && t < r[1];
const isDeal = (s: Sale) => s.status === "DP" || s.status === "Lunas";

export function periodStats(sales: Sale[], period: Period, now: Date) {
  const r = periodRanges(period, now);
  const pick = (range: readonly [Date, Date]) => sales.filter((s) => inRange(saleTime(s), range));
  const cur = pick(r.cur);
  const prev = pick(r.prev);
  const omzet = (list: Sale[]) => list.filter(isDeal).reduce((a, s) => a + s.grandTotal, 0);
  const deals = cur.filter(isDeal);
  const offers = cur.filter((s) => s.status === "Penawaran");
  const prevOmzet = omzet(prev);
  return {
    omzet: omzet(cur),
    prevOmzet,
    /** Persen perubahan terhadap periode sebelumnya; null bila tidak ada pembanding. */
    deltaPct: prevOmzet > 0 ? Math.round(((omzet(cur) - prevOmzet) / prevOmzet) * 100) : null,
    dealCount: deals.length,
    lunasCount: deals.filter((s) => s.status === "Lunas").length,
    dpCount: deals.filter((s) => s.status === "DP").length,
    offerCount: offers.length,
    conversionPct: cur.length > 0 ? Math.round((deals.length / cur.length) * 100) : null,
    compareLabel: r.label,
  };
}

/** Omzet (transaksi DP & Lunas) per hari untuk `days` hari terakhir, termasuk hari ini. */
export function dailyOmzet(sales: Sale[], days: number, now: Date) {
  const today = startOfDay(now);
  const out = Array.from({ length: days }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - i));
    return { date: d, total: 0 };
  });
  for (const s of sales) {
    if (!isDeal(s)) continue;
    const t = saleTime(s);
    if (!t) continue;
    const idx = Math.floor((startOfDay(t).getTime() - out[0].date.getTime()) / 86400000);
    if (idx >= 0 && idx < days) out[idx].total += s.grandTotal;
  }
  return out;
}

export function remainingOf(s: Pick<Sale, "status" | "grandTotal" | "dpPaid">): number {
  return s.status === "DP" ? Math.max(0, s.grandTotal - s.dpPaid) : 0;
}

/** Selisih hari kalender antara `t` dan `now` (0 = hari ini). */
export function daysAgo(t: Date | null, now: Date): number | null {
  if (!t) return null;
  return Math.max(0, Math.round((startOfDay(now).getTime() - startOfDay(t).getTime()) / 86400000));
}

/** Nomor WA internasional (62…) dari nomor lokal; null bila tidak valid. */
export function waNumber(phone: string): string | null {
  let d = (phone || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  else if (d.startsWith("8")) d = "62" + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** Omzet (DP & Lunas) dan jumlah transaksi per kasir pada periode terpilih, terbesar dulu. */
export function omzetByCashier(sales: Sale[], period: Period, now: Date) {
  const r = periodRanges(period, now).cur;
  const map = new Map<string, { name: string; omzet: number; count: number }>();
  for (const s of sales) {
    if (!s.cashierName || !inRange(saleTime(s), r)) continue;
    const e = map.get(s.cashierName) ?? { name: s.cashierName, omzet: 0, count: 0 };
    e.count += 1;
    if (isDeal(s)) e.omzet += s.grandTotal;
    map.set(s.cashierName, e);
  }
  return [...map.values()].sort((a, b) => b.omzet - a.omzet || b.count - a.count);
}
