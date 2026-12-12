import type { Sale } from "./types";

/**
 * Nomor nota berurut per tahun: INV-<yy><urutan 3 digit>, mis. INV-26003.
 * Urutan diambil dari angka terbesar pada nota tahun yang sama, lalu
 * dipastikan tidak bentrok dengan nomor yang sudah ada (termasuk nomor acak
 * lama dari versi sebelumnya).
 */
export function nextInvoiceId(
  sales: Pick<Sale, "id">[],
  now: Date = new Date()
): string {
  const yy = String(now.getFullYear()).slice(-2);
  const prefix = `INV-${yy}`;
  const used = new Set(sales.map((s) => s.id));

  let seq = 0;
  for (const s of sales) {
    if (!s.id.startsWith(prefix)) continue;
    const rest = s.id.slice(prefix.length);
    if (/^\d{3,}$/.test(rest)) seq = Math.max(seq, parseInt(rest, 10));
  }

  let candidate: string;
  do {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(3, "0")}`;
  } while (used.has(candidate));
  return candidate;
}
