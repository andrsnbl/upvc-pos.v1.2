// Token perangkat kasir (mode Supabase). Disimpan di browser perangkat ini saja;
// di database hanya hash-nya. Owner bisa mencabutnya kapan saja.
const KEY = "upvc_device_v1";
const LAST_CASHIER_KEY = "upvc_last_cashier_v1";

export function getDeviceToken(): string | null {
  try {
    const t = localStorage.getItem(KEY);
    return t && /^[0-9a-f]{64}$/.test(t) ? t : null;
  } catch {
    return null;
  }
}

export function setDeviceToken(token: string): void {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    /* penyimpanan diblokir: perangkat harus didaftarkan lagi setiap kali dibuka */
  }
}

export function clearDeviceToken(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* abaikan */
  }
}

/** Hanya pilihan nama kasir terakhir (kenyamanan); PIN tidak pernah disimpan. */
export function getLastCashier(): string {
  try {
    return localStorage.getItem(LAST_CASHIER_KEY) ?? "";
  } catch {
    return "";
  }
}
export function setLastCashier(id: string): void {
  try {
    localStorage.setItem(LAST_CASHIER_KEY, id);
  } catch {
    /* abaikan */
  }
}
