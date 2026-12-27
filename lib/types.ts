export type Category = "Pintu" | "Jendela";
export type ProductType = "Swing" | "Sliding" | "Fixed";
export type SaleStatus = "Penawaran" | "DP" | "Lunas";

export interface Product {
  id: string;
  name: string;
  category: Category;
  type: ProductType;
  leaves: number;
  pricePerSqm: number;
  desc: string;
}

export interface ColorOption {
  id: string;
  name: string;
  hex: string;
  extraPerSqm: number;
}

export interface GlassOption {
  id: string;
  name: string;
  pricePerSqm: number;
}

export interface Addon {
  id: string;
  name: string;
  unit: string;
  price: number;
}

export interface SaleItem {
  productName: string;
  widthCm: number;
  heightCm: number;
  billedArea: number;
  colorName: string;
  glassName: string;
  addonsSummary: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
}

export interface CartItem extends SaleItem {
  id: string;
}

export interface Sale {
  id: string;
  /** Tanggal untuk ditampilkan (mis. "12 Des 2026 09:15"). */
  date: string;
  /** Waktu pembuatan format ISO 8601, untuk pengurutan/filter periode. Tidak ada pada data lama. */
  createdAt?: string;
  customerName: string;
  customerPhone: string;
  status: SaleStatus;
  grandTotal: number;
  dpPaid: number;
  items: SaleItem[];
  /** Nama kasir & perangkat pembuat transaksi (hanya mode Supabase). */
  cashierName?: string;
  deviceName?: string;
}

export interface Settings {
  storeName: string;
  minAreaSqm: number;
  storeAddress?: string;
  storePhone?: string;
  /** Logo toko: data URL PNG/JPEG/WebP kecil (lihat lib/image.ts). Kosong = ikon bawaan. */
  logo?: string;
}

export interface Database {
  settings: Settings;
  products: Product[];
  colors: ColorOption[];
  glass: GlassOption[];
  addons: Addon[];
  sales: Sale[];
}

export type CrudEntity = "product" | "color" | "glass" | "addon";
