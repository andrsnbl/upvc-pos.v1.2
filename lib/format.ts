export function formatRp(num: number | undefined | null): string {
  return "Rp " + Math.round(num || 0).toLocaleString("id-ID");
}

/** Salin teks ke clipboard dengan fallback untuk browser lama / konteks non-HTTPS. */
export async function copyText(text: string): Promise<void> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    /* lanjut ke fallback */
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, 99999);
  document.execCommand("copy");
  document.body.removeChild(ta);
}
