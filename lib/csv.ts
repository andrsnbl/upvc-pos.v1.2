import type { Sale } from "./types";

// Excel versi Indonesia memakai ";" sebagai pemisah kolom (koma = desimal),
// sehingga CSV berkoma terbuka sebagai satu kolom panjang.
const SEP = ";";

/**
 * Cell teks. Awalan = + - @ (atau tab/CR) diperlakukan Excel sebagai rumus
 * (CSV injection), jadi diberi apostrof di depan agar dibaca sebagai teks.
 */
export function toCsvCell(value: string | number): string {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * Nomor telepon ditulis sebagai ="0812..." agar Excel tidak membuang angka 0
 * di depan atau mengubahnya menjadi notasi ilmiah. Nilai selain nomor biasa
 * diperlakukan sebagai teks.
 */
export function toPhoneCell(value: string): string {
  const v = value.trim();
  if (/^\+?\d{6,20}$/.test(v)) return `="${v}"`;
  return toCsvCell(v);
}

export function buildSalesCsv(sales: Sale[]): string {
  const headers = [
    "No Nota",
    "Tanggal",
    "Pelanggan",
    "No WA",
    "Kasir",
    "Perangkat",
    "Status",
    "Total Tagihan",
    "Sudah Dibayar",
    "Sisa Tagihan",
    "Rincian Item",
  ].map(toCsvCell);

  const rows = sales.map((s) => {
    const rem = s.status === "DP" ? Math.max(0, s.grandTotal - s.dpPaid) : 0;
    const itemDesc = s.items
      .map((i) => `${i.productName} (${i.widthCm}x${i.heightCm}cm x${i.qty})`)
      .join(" | ");
    return [
      toCsvCell(s.id),
      toCsvCell(s.date),
      toCsvCell(s.customerName),
      toPhoneCell(s.customerPhone),
      toCsvCell(s.cashierName ?? ""),
      toCsvCell(s.deviceName ?? ""),
      toCsvCell(s.status),
      toCsvCell(s.grandTotal),
      toCsvCell(s.dpPaid),
      toCsvCell(rem),
      toCsvCell(itemDesc),
    ].join(SEP);
  });

  return "\uFEFF" + [headers.join(SEP), ...rows].join("\r\n");
}
