// Akses data ke Supabase. Semua fungsi melempar Error berpesan Indonesia bila gagal.
import { getSupabase } from "./supabase";
import { formatDateTime } from "./format";
import { isValidLogo } from "./image";
import type {
  Addon,
  ColorOption,
  CrudEntity,
  Database,
  GlassOption,
  Product,
  Sale,
  SaleItem,
  Settings,
} from "./types";

type Row = Record<string, unknown>;

function fail(action: string, err: { message?: string } | null): never {
  console.warn(`[supabase] ${action}:`, err);
  throw new Error(`${action}: ${err?.message ?? "gagal"}`);
}

const num = (v: unknown) => Number(v) || 0;

// ---- pemetaan baris <-> objek aplikasi ---------------------------------

const toSettings = (r: Row): Settings => ({
  storeName: String(r.store_name),
  minAreaSqm: num(r.min_area_sqm) || 1,
  storeAddress: String(r.store_address ?? ""),
  storePhone: String(r.store_phone ?? ""),
  ...(isValidLogo(r.logo) ? { logo: r.logo } : {}),
});

const toProduct = (r: Row): Product => ({
  id: String(r.id),
  name: String(r.name),
  category: r.category as Product["category"],
  type: r.type as Product["type"],
  leaves: num(r.leaves),
  pricePerSqm: num(r.price_per_sqm),
  desc: String(r.description ?? ""),
});
const toColor = (r: Row): ColorOption => ({
  id: String(r.id),
  name: String(r.name),
  hex: String(r.hex),
  extraPerSqm: num(r.extra_per_sqm),
});
const toGlass = (r: Row): GlassOption => ({
  id: String(r.id),
  name: String(r.name),
  pricePerSqm: num(r.price_per_sqm),
});
const toAddon = (r: Row): Addon => ({
  id: String(r.id),
  name: String(r.name),
  unit: String(r.unit),
  price: num(r.price),
});

export function toSale(r: Row): Sale {
  const createdAt = r.created_at ? String(r.created_at) : undefined;
  const label = r.date_label ? String(r.date_label) : null;
  return {
    id: String(r.id),
    date: label ?? (createdAt ? formatDateTime(new Date(createdAt)) : "-"),
    ...(createdAt ? { createdAt } : {}),
    customerName: String(r.customer_name),
    customerPhone: String(r.customer_phone ?? "-"),
    status: r.status as Sale["status"],
    grandTotal: num(r.grand_total),
    dpPaid: num(r.dp_paid),
    items: (Array.isArray(r.items) ? r.items : []) as SaleItem[],
    ...(r.cashier_name ? { cashierName: String(r.cashier_name) } : {}),
    ...(r.device_name ? { deviceName: String(r.device_name) } : {}),
  };
}

const TABLE = {
  product: "products",
  color: "colors",
  glass: "glass",
  addon: "addons",
} as const;

function entityRow(entity: CrudEntity, p: Product | ColorOption | GlassOption | Addon): Row {
  switch (entity) {
    case "product": {
      const x = p as Product;
      return { id: x.id, name: x.name, category: x.category, type: x.type, leaves: x.leaves, price_per_sqm: x.pricePerSqm, description: x.desc };
    }
    case "color": {
      const x = p as ColorOption;
      return { id: x.id, name: x.name, hex: x.hex, extra_per_sqm: x.extraPerSqm };
    }
    case "glass": {
      const x = p as GlassOption;
      return { id: x.id, name: x.name, price_per_sqm: x.pricePerSqm };
    }
    default: {
      const x = p as Addon;
      return { id: x.id, name: x.name, unit: x.unit, price: x.price };
    }
  }
}

// ---- baca ----------------------------------------------------------------

/** Master data + pengaturan (boleh dibaca kasir tanpa login). */
export async function loadMaster(): Promise<Omit<Database, "sales">> {
  const sb = getSupabase();
  const [s, p, c, g, a] = await Promise.all([
    sb.from("settings").select("*").eq("id", 1).maybeSingle(),
    sb.from("products").select("*").order("sort_order"),
    sb.from("colors").select("*").order("sort_order"),
    sb.from("glass").select("*").order("sort_order"),
    sb.from("addons").select("*").order("sort_order"),
  ]);
  if (s.error) fail("Gagal memuat pengaturan", s.error);
  if (p.error) fail("Gagal memuat produk", p.error);
  if (c.error) fail("Gagal memuat warna", c.error);
  if (g.error) fail("Gagal memuat kaca", g.error);
  if (a.error) fail("Gagal memuat aksesoris", a.error);
  if (!s.data) throw new Error("Data awal belum ada di database. Jalankan supabase/seed.sql.");

  const settings = toSettings(s.data);
  return {
    settings,
    products: (p.data ?? []).map(toProduct),
    colors: (c.data ?? []).map(toColor),
    glass: (g.data ?? []).map(toGlass),
    addons: (a.data ?? []).map(toAddon),
  };
}

/** Riwayat transaksi (hanya owner; untuk kasir hasilnya kosong karena RLS). */
export async function loadSales(): Promise<Sale[]> {
  const sb = getSupabase();
  const PAGE = 1000; // batas baris per permintaan di Supabase
  const out: Row[] = [];
  for (let from = 0; from < 100000; from += PAGE) {
    const { data, error } = await sb
      .from("sales")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) fail("Gagal memuat transaksi", error);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out.map(toSale);
}

// ---- tulis ---------------------------------------------------------------

export async function upsertEntity(
  entity: CrudEntity,
  payload: Product | ColorOption | GlassOption | Addon
): Promise<void> {
  const { error } = await getSupabase().from(TABLE[entity]).upsert(entityRow(entity, payload));
  if (error) fail("Gagal menyimpan data", error);
}

export async function removeEntity(entity: CrudEntity, id: string): Promise<void> {
  const { error } = await getSupabase().from(TABLE[entity]).delete().eq("id", id);
  if (error) fail("Gagal menghapus data", error);
}

export async function saveSettingsRemote(s: Settings): Promise<void> {
  const { error } = await getSupabase().from("settings").upsert({
    id: 1,
    store_name: s.storeName,
    min_area_sqm: s.minAreaSqm,
    store_address: s.storeAddress ?? "",
    store_phone: s.storePhone ?? "",
    logo: s.logo ?? null,
  });
  if (error) fail("Gagal menyimpan pengaturan", error);
}

/** Galat khusus: token perangkat tidak dikenal / sudah dicabut (kode SQL 28000). */
export class DeviceInvalidError extends Error {
  constructor(message = "Perangkat tidak terdaftar atau aksesnya sudah dicabut.") {
    super(message);
    this.name = "DeviceInvalidError";
  }
}

function checkDevice(action: string, err: { message?: string; code?: string } | null): void {
  if (!err) return;
  if (err.code === "28000") throw new DeviceInvalidError(err.message);
  fail(action, err);
}

export interface KasirBootstrap {
  master: Omit<Database, "sales">;
  cashiers: CashierRef[];
  deviceName: string;
}
export interface CashierRef {
  id: string;
  name: string;
}

/** Data awal kasir lewat token perangkat (tanpa membaca tabel langsung). */
export async function bootstrapKasir(token: string): Promise<KasirBootstrap> {
  const { data, error } = await getSupabase().rpc("kasir_bootstrap", { p_token: token });
  checkDevice("Gagal memuat data kasir", error);
  const d = (data ?? {}) as Record<string, unknown>;
  const list = (k: string) => (Array.isArray(d[k]) ? (d[k] as Row[]) : []);
  if (!d.settings) throw new Error("Data awal belum ada di database. Jalankan supabase/seed.sql.");
  return {
    master: {
      settings: toSettings(d.settings as Row),
      products: list("products").map(toProduct),
      colors: list("colors").map(toColor),
      glass: list("glass").map(toGlass),
      addons: list("addons").map(toAddon),
    },
    cashiers: list("cashiers").map((c) => ({ id: String(c.id), name: String(c.name) })),
    deviceName: String((d.device as Row | undefined)?.name ?? ""),
  };
}

/** Daftarkan perangkat dengan kode dari Owner. Mengembalikan token, atau pesan galat. */
export async function enrollDevice(
  code: string,
  name: string
): Promise<{ ok: true; token: string } | { ok: false; message: string }> {
  const { data, error } = await getSupabase().rpc("enroll_device", { p_code: code, p_name: name });
  if (error) fail("Gagal mendaftarkan perangkat", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.ok || !row.token) return { ok: false, message: String(row?.message ?? "Gagal mendaftarkan perangkat.") };
  return { ok: true, token: String(row.token) };
}

/** Kasir menyimpan transaksi: perangkat + kasir + PIN diperiksa server; nomor nota dibuat server. */
export async function createSaleDevice(
  sale: Sale,
  token: string,
  cashierId: string,
  pin: string
): Promise<Sale> {
  const { data, error } = await getSupabase().rpc("create_sale_device", {
    p_token: token,
    p_cashier_id: cashierId,
    p_pin: pin,
    p_customer_name: sale.customerName,
    p_customer_phone: sale.customerPhone,
    p_status: sale.status,
    p_grand_total: sale.grandTotal,
    p_dp_paid: sale.dpPaid,
    p_items: sale.items,
    p_date_label: sale.date,
  });
  checkDevice("Gagal menyimpan transaksi", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.ok) throw new Error(String(row?.message ?? "Gagal menyimpan transaksi."));
  if (!row.sale_id) throw new Error("Server tidak mengembalikan nomor nota.");
  return {
    ...sale,
    id: String(row.sale_id),
    createdAt: row.sale_created_at ? String(row.sale_created_at) : sale.createdAt,
    ...(row.cashier_name ? { cashierName: String(row.cashier_name) } : {}),
    ...(row.device_name ? { deviceName: String(row.device_name) } : {}),
  };
}

// ---- Owner: kasir & perangkat ----------------------------------------------

export interface CashierRow {
  id: string;
  name: string;
  active: boolean;
  locked: boolean;
  createdAt: string;
}
export interface DeviceRow {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

export async function ownerListCashiers(): Promise<CashierRow[]> {
  const { data, error } = await getSupabase().rpc("owner_list_cashiers");
  if (error) fail("Gagal memuat kasir", error);
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    active: r.active === true,
    locked: r.locked === true,
    createdAt: String(r.created_at),
  }));
}

export async function ownerSaveCashier(
  id: string | null,
  name: string,
  pin: string | null,
  active: boolean
): Promise<void> {
  const { error } = await getSupabase().rpc("owner_save_cashier", {
    p_id: id,
    p_name: name,
    p_pin: pin,
    p_active: active,
  });
  if (error) fail("Gagal menyimpan kasir", error);
}

export async function ownerListDevices(): Promise<DeviceRow[]> {
  const { data, error } = await getSupabase().rpc("owner_list_devices");
  if (error) fail("Gagal memuat perangkat", error);
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    active: r.active === true,
    createdAt: String(r.created_at),
    lastSeenAt: r.last_seen_at ? String(r.last_seen_at) : null,
  }));
}

export async function ownerSetDeviceActive(id: string, active: boolean): Promise<void> {
  const { error } = await getSupabase().rpc("owner_set_device_active", { p_id: id, p_active: active });
  if (error) fail("Gagal mengubah akses perangkat", error);
}

export async function ownerDeleteDevice(id: string): Promise<void> {
  const { error } = await getSupabase().rpc("owner_delete_device", { p_id: id });
  if (error) fail("Gagal menghapus perangkat", error);
}

export async function ownerCreateEnrollCode(): Promise<{ code: string; expiresAt: string }> {
  const { data, error } = await getSupabase().rpc("owner_create_enroll_code");
  if (error) fail("Gagal membuat kode", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.code) throw new Error("Server tidak mengembalikan kode.");
  return { code: String(row.code), expiresAt: String(row.expires_at) };
}

/** Owner mendaftarkan perangkat yang sedang dipakai (tanpa kode). Mengembalikan token. */
export async function ownerRegisterDevice(name: string): Promise<string> {
  const { data, error } = await getSupabase().rpc("owner_register_device", { p_name: name });
  if (error) fail("Gagal mendaftarkan perangkat", error);
  return String(data);
}

export async function markPaidRemote(id: string, grandTotal: number): Promise<void> {
  const { error } = await getSupabase()
    .from("sales")
    .update({ status: "Lunas", dp_paid: grandTotal })
    .eq("id", id);
  if (error) fail("Gagal menandai lunas", error);
}

export async function deleteSaleRemote(id: string): Promise<void> {
  const { error } = await getSupabase().from("sales").delete().eq("id", id);
  if (error) fail("Gagal menghapus transaksi", error);
}

export async function clearSalesRemote(): Promise<void> {
  const { error } = await getSupabase().from("sales").delete().neq("id", "");
  if (error) fail("Gagal menghapus riwayat", error);
}

/** Ganti seluruh data dalam satu transaksi (pulihkan cadangan / impor / reset). */
export async function replaceAllRemote(next: Database): Promise<void> {
  const { error } = await getSupabase().rpc("replace_all_data", { p_data: next });
  if (error) fail("Gagal mengganti data", error);
}

// ---- autentikasi owner ----------------------------------------------------

export async function signInOwner(email: string, password: string): Promise<boolean> {
  const sb = getSupabase();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return false;
  if (await isOwnerRemote()) return true;
  await sb.auth.signOut(); // akun valid tetapi bukan owner
  return false;
}

export async function isOwnerRemote(): Promise<boolean> {
  const { data, error } = await getSupabase().rpc("is_owner");
  return !error && data === true;
}

export async function signOutOwner(): Promise<void> {
  await getSupabase().auth.signOut();
}

export async function changePasswordRemote(newPassword: string): Promise<boolean> {
  const { error } = await getSupabase().auth.updateUser({ password: newPassword });
  return !error;
}
