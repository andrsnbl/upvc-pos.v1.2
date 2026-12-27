// Membuat app/dark.css: penimpa warna mode gelap untuk semua kelas warna Tailwind
// yang dipakai di app/ dan components/.
//
// Pakai:   node scripts/gen-dark-css.mjs
// Jalankan ulang setelah menambah kelas warna baru (mis. bg-sky-50). Skrip memberi
// PERINGATAN untuk kelas warna yang belum punya aturan gelap (atau belum ditandai
// sengaja dibiarkan), supaya tidak ada yang terlewat diam-diam.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DIRS = ["app", "components"];

// ---- palet gelap -----------------------------------------------------------
const BG = {
  "white": "#111a2e",
  "slate-50": "#0b1220",
  "slate-100": "#1b2740",
  "slate-200": "#24324d",
  "slate-800": "#475569", // pilihan status "Penawaran" yang dipilih
  "slate-900": "#2b3a55", // toast: lebih terang dari latar agar terlihat
  "sky-50": "rgba(14,165,233,.13)",
  "sky-100": "rgba(14,165,233,.22)",
  "indigo-50": "rgba(99,102,241,.13)",
  "indigo-100": "rgba(99,102,241,.22)",
  "violet-50": "rgba(139,92,246,.13)",
  "purple-100": "rgba(168,85,247,.22)",
  "teal-50": "rgba(20,184,166,.13)",
  "emerald-50": "rgba(16,185,129,.13)",
  "amber-50": "rgba(245,158,11,.13)",
  "amber-100": "rgba(245,158,11,.22)",
  "rose-50": "rgba(244,63,94,.13)",
  "rose-100": "rgba(244,63,94,.22)",
};
const TEXT = {
  "slate-950": "#f8fafc", "slate-900": "#f1f5f9", "slate-800": "#e2e8f0", "slate-700": "#cbd5e1",
  "slate-600": "#b4c0d2", "slate-500": "#94a3b8", "slate-400": "#75849c", "slate-300": "#475569",
  "sky-600": "#38bdf8", "sky-700": "#7dd3fc", "sky-900": "#bae6fd",
  "indigo-600": "#818cf8", "indigo-700": "#a5b4fc", "indigo-800": "#a5b4fc", "indigo-900": "#c7d2fe",
  "violet-600": "#a78bfa", "purple-800": "#d8b4fe", "teal-700": "#5eead4",
  "emerald-600": "#34d399", "emerald-700": "#6ee7b7", "emerald-900": "#a7f3d0",
  "amber-600": "#fbbf24", "amber-700": "#fcd34d", "amber-800": "#fde68a", "amber-900": "#fef3c7",
  "rose-600": "#fb7185", "rose-700": "#fda4af", "rose-800": "#fecdd3",
};
const BORDER = {
  "slate-100": "#1a2338", "slate-200": "#263349", "slate-300": "#334155", "slate-400": "#475569", "slate-800": "#94a3b8",
  "sky-100": "rgba(14,165,233,.22)", "sky-200": "rgba(56,189,248,.35)",
  "indigo-100": "rgba(99,102,241,.22)", "indigo-200": "rgba(129,140,248,.35)",
  "rose-100": "rgba(244,63,94,.22)", "rose-200": "rgba(244,63,94,.35)", "rose-300": "rgba(244,63,94,.5)",
  "amber-200": "rgba(245,158,11,.35)", "amber-300": "rgba(245,158,11,.5)",
};
const DIVIDE = { "slate-100": "#1a2338", "slate-200": "#263349" };
const TABLES = { bg: BG, text: TEXT, border: BORDER, divide: DIVIDE };

// Sengaja TIDAK diubah (tetap sama di mode gelap): tombol/aksen solid, gradien, bayangan,
// cincin fokus, overlay, dan teks di atas latar berwarna gelap (banner ringkasan).
const KEEP = new RegExp(
  "^(?:(?:hover|focus|active|disabled|peer-checked):)*(?:" +
    [
      "text-white", "bg-transparent", "border-white/\\d+", "bg-white/15",
      "(?:bg|border)-(?:indigo|emerald|rose|blue|sky)-(?:[4-9]00)", "border-amber-[4-9]00", "border-slate-900",
      "text-(?:indigo-(?:100|200)|emerald-(?:200|300)|amber-(?:300|500))",
      "(?:from|via|to)-.+", "shadow-.+", "ring-.+", "bg-slate-(?:900|950)/\\d+", "bg-slate-950/\\d+",
      "(?:bg|text|border)-emerald-400", "hover:text-white",
    ].join("|") + ")$"
);

// ---- pindai kelas ----------------------------------------------------------
const TOKEN = /(?:(?:hover|focus|active|disabled|placeholder|group-hover|focus-within|focus-visible|peer-checked):)*(?:bg|text|border|ring|divide|from|to|via|shadow|outline)-(?:white|black|transparent|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})(?:\/\d+)?/g;

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(f.name)) out.push(p);
  }
  return out;
}
const classes = new Set();
for (const d of DIRS) for (const f of walk(path.join(ROOT, d))) {
  for (const m of fs.readFileSync(f, "utf8").matchAll(TOKEN)) classes.add(m[0]);
}

// ---- hasil -----------------------------------------------------------------
const esc = (s) => s.replace(/[:/.]/g, (c) => "\\" + c);
const withAlpha = (color, alpha) => {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  const rgba = color.match(/^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/);
  return rgba ? `rgba(${rgba[1]},${rgba[2]},${rgba[3]},${(parseFloat(rgba[4]) * alpha).toFixed(3)})` : color;
};

const rules = [];
const unmapped = [];
for (const cls of [...classes].sort()) {
  if (KEEP.test(cls)) continue;
  const parts = cls.split(":");
  const base = parts.pop();
  const variants = parts;
  const m = base.match(/^(bg|text|border|divide|ring|outline|placeholder)-(.+?)(?:\/(\d+))?$/);
  if (!m) { unmapped.push(cls); continue; }
  const [, kind, name, alphaPct] = m;
  const isPlaceholder = variants.includes("placeholder");
  const table = TABLES[isPlaceholder ? "text" : kind];
  const hover = variants.find((v) => v === "hover");
  const focus = variants.find((v) => v === "focus");
  const peer = variants.includes("peer-checked");
  const other = variants.filter((v) => !["hover", "focus", "placeholder", "peer-checked"].includes(v));
  if (!table || other.length) { unmapped.push(cls); continue; }
  let color = table[name];
  if (!color) { unmapped.push(cls); continue; }
  if (alphaPct) color = withAlpha(color, Number(alphaPct) / 100);
  const prop = isPlaceholder || kind === "text" ? "color" : kind === "bg" ? "background-color" : kind === "border" ? "border-color" : null;
  if (!prop && kind !== "divide") { unmapped.push(cls); continue; }
  let sel = (peer ? ".peer:checked ~ " : "") + "." + esc(cls);
  if (hover) sel += ":hover";
  if (focus) sel += ":focus";
  if (isPlaceholder) sel += "::placeholder";
  const notPaper = ":not(.nota-paper):not(.nota-paper *)";
  if (kind === "divide") rules.push(`html.dark ${sel} > :not([hidden]) ~ :not([hidden])${notPaper} { border-color: ${color}; }`);
  else rules.push(`html.dark ${sel}${notPaper} { ${prop}: ${color}; }`);
}

const header = `/* BERKAS HASIL GENERATOR: jangan diedit tangan.
 * Buat ulang dengan:  node scripts/gen-dark-css.mjs
 * Mode gelap aktif bila <html> memiliki kelas "dark". Kertas nota (.nota-paper) dan
 * hasil cetak tetap terang. */
`;
const css = header + "@media screen {\n  html.dark { color-scheme: dark; }\n" + rules.map((r) => "  " + r).join("\n") + "\n}\n";
fs.writeFileSync(path.join(ROOT, "app/dark.css"), css);
console.log(`kelas ditemukan: ${classes.size}, aturan gelap: ${rules.length}`);
if (unmapped.length) {
  console.log("PERINGATAN belum dipetakan (tambahkan ke tabel atau KEEP):\n  " + unmapped.join("\n  "));
  process.exitCode = 1;
}
