// Logo toko: gambar diperkecil di browser lalu disimpan sebagai data URL di pengaturan
// (localStorage atau kolom settings.logo di Supabase), sehingga tidak butuh storage terpisah.

export const MAX_LOGO_INPUT_BYTES = 5 * 1024 * 1024; // berkas asli maks 5 MB
export const MAX_LOGO_CHARS = 250_000; // panjang data URL maks (±180 KB); sama dengan batas di database
const LOGO_PREFIX = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** true bila string adalah data URL gambar PNG/JPEG/WebP yang aman dan tidak terlalu besar. */
export function isValidLogo(v: unknown): v is string {
  return typeof v === "string" && v.length <= MAX_LOGO_CHARS && LOGO_PREFIX.test(v);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gambar tidak dapat dibaca. Pastikan berkasnya tidak rusak."));
    };
    img.src = url;
  });
}

/**
 * Ubah berkas gambar menjadi logo kecil (sisi terpanjang ≤ 256 px, turun bertahap bila
 * masih terlalu besar). Melempar Error berpesan Indonesia bila tidak sesuai.
 */
export async function fileToLogoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error("Format harus PNG, JPG, atau WebP.");
  }
  if (file.size > MAX_LOGO_INPUT_BYTES) {
    throw new Error("Ukuran berkas maksimal 5 MB.");
  }
  const img = await loadImage(file);
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  if (!w0 || !h0) throw new Error("Gambar tidak valid.");

  for (const maxSide of [256, 192, 128]) {
    const scale = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser tidak mendukung pemrosesan gambar.");
    ctx.drawImage(img, 0, 0, w, h);
    // WebP menjaga transparansi dan kecil; browser yang tak mendukung otomatis memberi PNG
    for (const type of ["image/webp", "image/png"]) {
      const url = canvas.toDataURL(type, 0.9);
      if (isValidLogo(url)) return url;
    }
  }
  throw new Error("Gambar terlalu kompleks untuk dijadikan logo. Gunakan gambar yang lebih sederhana.");
}
