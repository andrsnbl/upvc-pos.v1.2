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

  const settings: Settings = {
    storeName: String(s.data.store_name),
    minAreaSqm: num(s.data.min_area_sqm) || 1,
    storeAddress: String(s.data.store_address ?? ""),
    storePhone: String(s.data.store_phone ?? ""),
    ...(isValidLogo(s.data.logo) ? { logo: s.data.logo } : {}),
  };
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

/** Dipakai kasir: nomor nota dibuat server. Mengembalikan Sale lengkap. */
export async function createSaleRemote(sale: Sale): Promise<Sale> {
  const { data, error } = await getSupabase().rpc("create_sale", {
    p_customer_name: sale.customerName,
    p_customer_phone: sale.customerPhone,
    p_status: sale.status,
    p_grand_total: sale.grandTotal,
    p_dp_paid: sale.dpPaid,
    p_items: sale.items,
    p_date_label: sale.date,
  });
  if (error) fail("Gagal menyimpan transaksi", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.sale_id) throw new Error("Server tidak mengembalikan nomor nota.");
  return {
    ...sale,
    id: String(row.sale_id),
    createdAt: row.sale_created_at ? String(row.sale_created_at) : sale.createdAt,
  };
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
