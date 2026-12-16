// Tema terang/gelap. Pilihan disimpan di localStorage; bila belum memilih, mengikuti sistem.
export const THEME_KEY = "upvc_theme_v1";
export type Theme = "light" | "dark";

/** Skrip kecil yang dijalankan sebelum halaman digambar agar tidak berkedip terang dulu. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark")}catch(e){}})();`;

export function readStoredTheme(): Theme | null {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "dark" || t === "light" ? t : null;
  } catch {
    return null;
  }
}

export function applyTheme(t: Theme): void {
  document.documentElement.classList.toggle("dark", t === "dark");
}

export function storeTheme(t: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* abaikan: tema tetap berlaku sampai halaman dimuat ulang */
  }
}
