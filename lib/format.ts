export function formatRp(num: number | undefined | null): string {
  return "Rp " + Math.round(num || 0).toLocaleString("id-ID");
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/**
 * Tanggal & jam untuk nota, mis. "12 Des 2026 09:15". Dibuat manual (bukan
 * toLocale*) agar hasilnya sama di semua browser: jam memakai titik dua, bukan
 * titik ("09.15") seperti pada locale id-ID.
 */
export function formatDateTime(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())} ${BULAN[d.getMonth()]} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Salin teks ke clipboard dengan fallback untuk browser lama / konteks non-HTTPS.
 * Mengembalikan true hanya jika penyalinan benar-benar berhasil.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* lanjut ke fallback */
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  try {
    ta.select();
    ta.setSelectionRange(0, 99999);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(ta);
  }
}
