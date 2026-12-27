import { isValidLogo } from "./image";
import type {
  Addon,
  ColorOption,
  Database,
  GlassOption,
  Product,
  Sale,
  SaleItem,
} from "./types";

export const BACKUP_APP = "upvc-master-pos";
export const BACKUP_VERSION = 1;

/** Susun isi berkas cadangan (JSON). Kata sandi Owner sengaja tidak disertakan. */
export function buildBackup(db: Database): string {
  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: db,
    },
    null,
    2
  );
}

export function backupFileName(now: Date = new Date()): string {
  return `Cadangan_uPVC_POS_${now.toISOString().slice(0, 10)}.json`;
}

export type ParseResult =
  | { ok: true; db: Database }
  | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isNonNeg = (v: unknown): v is number => isNum(v) && v >= 0;

// Batas yang sama dengan aturan di database (supabase/migrations), agar berkas yang
// lolos di sini juga diterima saat dipulihkan ke Supabase.
const idOk = (v: unknown): v is string => isStr(v) && v.length >= 1 && v.length <= 60;
const nameOk = (v: unknown, max = 200): v is string =>
  isStr(v) && v.trim().length >= 1 && v.length <= max;
const HEX = /^#[0-9a-fA-F]{6}$/;

const CATEGORIES = ["Pintu", "Jendela"];
const TYPES = ["Swing", "Sliding", "Fixed"];
const STATUSES = ["Penawaran", "DP", "Lunas"];

class BackupError extends Error {}

function fail(msg: string): never {
  throw new BackupError(msg);
}

function list(raw: unknown, name: string): unknown[] {
  if (!Array.isArray(raw)) fail(`Bagian "${name}" tidak ditemukan atau bukan daftar.`);
  return raw;
}

function ensureUniqueIds(items: { id: string }[], name: string) {
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.id)) fail(`ID ganda pada "${name}": ${it.id}`);
    seen.add(it.id);
  }
}

function toProduct(v: unknown, i: number): Product {
  if (
    !isObj(v) || !idOk(v.id) || !nameOk(v.name) ||
    !CATEGORIES.includes(v.category as string) ||
    !TYPES.includes(v.type as string) ||
    !isNonNeg(v.leaves) || !Number.isInteger(v.leaves) || v.leaves > 20 ||
    !isNonNeg(v.pricePerSqm) ||
    (isStr(v.desc) && v.desc.length > 500)
  ) fail(`Data produk ke-${i + 1} tidak valid.`);
  return {
    id: v.id as string,
    name: v.name as string,
    category: v.category as Product["category"],
    type: v.type as Product["type"],
    leaves: v.leaves as number,
    pricePerSqm: v.pricePerSqm as number,
    desc: isStr(v.desc) ? v.desc : "",
  };
}

function toColor(v: unknown, i: number): ColorOption {
  if (!isObj(v) || !idOk(v.id) || !nameOk(v.name) || !isStr(v.hex) || !HEX.test(v.hex) || !isNonNeg(v.extraPerSqm))
    fail(`Data warna ke-${i + 1} tidak valid.`);
  return { id: v.id as string, name: v.name as string, hex: v.hex as string, extraPerSqm: v.extraPerSqm as number };
}

function toGlass(v: unknown, i: number): GlassOption {
  if (!isObj(v) || !idOk(v.id) || !nameOk(v.name) || !isNonNeg(v.pricePerSqm))
    fail(`Data kaca ke-${i + 1} tidak valid.`);
  return { id: v.id as string, name: v.name as string, pricePerSqm: v.pricePerSqm as number };
}

function toAddon(v: unknown, i: number): Addon {
  if (!isObj(v) || !idOk(v.id) || !nameOk(v.name) || !nameOk(v.unit, 30) || !isNonNeg(v.price))
    fail(`Data aksesoris ke-${i + 1} tidak valid.`);
  return { id: v.id as string, name: v.name as string, unit: v.unit as string, price: v.price as number };
}

function toSaleItem(v: unknown, sid: string): SaleItem {
  if (
    !isObj(v) || !isStr(v.productName) || v.productName.length > 500 ||
    !isNonNeg(v.widthCm) || !isNonNeg(v.heightCm) || !isNonNeg(v.billedArea) ||
    !isNonNeg(v.qty) || !isNonNeg(v.unitPrice) || !isNonNeg(v.subtotal)
  ) fail(`Item pada transaksi ${sid} tidak valid.`);
  return {
    productName: v.productName as string,
    widthCm: v.widthCm as number,
    heightCm: v.heightCm as number,
    billedArea: v.billedArea as number,
    colorName: isStr(v.colorName) ? v.colorName : "-",
    glassName: isStr(v.glassName) ? v.glassName : "-",
    addonsSummary: isStr(v.addonsSummary) ? v.addonsSummary : "-",
    qty: v.qty as number,
    unitPrice: v.unitPrice as number,
    subtotal: v.subtotal as number,
  };
}

function toSale(v: unknown, i: number): Sale {
  if (
    !isObj(v) || !isStr(v.id) || v.id.length < 1 || v.id.length > 60 ||
    !isStr(v.date) || v.date.length > 40 || !nameOk(v.customerName) ||
    (isStr(v.customerPhone) && v.customerPhone.length > 40) ||
    !STATUSES.includes(v.status as string) ||
    !isNonNeg(v.grandTotal) || !isNonNeg(v.dpPaid) || v.dpPaid > v.grandTotal ||
    !Array.isArray(v.items) || v.items.length < 1 || v.items.length > 200
  ) fail(`Data transaksi ke-${i + 1} tidak valid.`);
  const id = v.id as string;
  return {
    id,
    date: v.date as string,
    ...(isStr(v.createdAt) ? { createdAt: v.createdAt } : {}),
    customerName: v.customerName as string,
    customerPhone: isStr(v.customerPhone) ? v.customerPhone : "-",
    status: v.status as Sale["status"],
    grandTotal: v.grandTotal as number,
    dpPaid: v.dpPaid as number,
    ...(isStr(v.cashierName) && v.cashierName.trim() ? { cashierName: v.cashierName.trim().slice(0, 60) } : {}),
    ...(isStr(v.deviceName) && v.deviceName.trim() ? { deviceName: v.deviceName.trim().slice(0, 60) } : {}),
    items: (v.items as unknown[]).map((it) => toSaleItem(it, id)),
  };
}

/**
 * Baca & validasi berkas cadangan. Hanya field yang dikenal yang dibawa,
 * sehingga isi berkas yang diubah/rusak tidak merusak aplikasi.
 */
export function parseBackup(text: string): ParseResult {
  try {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      fail("Berkas bukan JSON yang valid.");
    }
    // Terima format berbungkus {app, data} maupun objek database langsung.
    const root = isObj(json) && isObj(json.data) ? json.data : json;
    if (!isObj(root)) fail("Format cadangan tidak dikenali.");
    if (isObj(json) && "app" in json && json.app !== BACKUP_APP)
      fail("Berkas ini bukan cadangan uPVC Master POS.");

    const s = root.settings;
    if (
      !isObj(s) || !nameOk(s.storeName, 120) || !isNum(s.minAreaSqm) ||
      s.minAreaSqm < 0.1 || s.minAreaSqm > 10 ||
      (isStr(s.storeAddress) && s.storeAddress.length > 300) ||
      (isStr(s.storePhone) && s.storePhone.length > 40)
    )
      fail('Bagian "settings" tidak valid.');

    const products = list(root.products, "products").map(toProduct);
    const colors = list(root.colors, "colors").map(toColor);
    const glass = list(root.glass, "glass").map(toGlass);
    const addons = list(root.addons, "addons").map(toAddon);
    const sales = list(root.sales, "sales").map(toSale);

    if (products.length < 1) fail("Cadangan harus memuat minimal 1 produk.");
    if (colors.length < 1) fail("Cadangan harus memuat minimal 1 warna.");
    if (glass.length < 1) fail("Cadangan harus memuat minimal 1 variasi kaca.");

    ensureUniqueIds(products, "products");
    ensureUniqueIds(colors, "colors");
    ensureUniqueIds(glass, "glass");
    ensureUniqueIds(addons, "addons");
    ensureUniqueIds(sales, "sales");

    return {
      ok: true,
      db: {
        settings: {
          storeName: s.storeName as string,
          minAreaSqm: s.minAreaSqm as number,
          storeAddress: isStr(s.storeAddress) ? s.storeAddress : "",
          storePhone: isStr(s.storePhone) ? s.storePhone : "",
          ...(isValidLogo(s.logo) ? { logo: s.logo } : {}),
        },
        products,
        colors,
        glass,
        addons,
        sales,
      },
    };
  } catch (e) {
    if (e instanceof BackupError) return { ok: false, error: e.message };
    return { ok: false, error: "Berkas cadangan tidak dapat dibaca." };
  }
}
