import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Variabel NEXT_PUBLIC_* harus ditulis persis seperti ini agar Next.js
// menyisipkannya saat build. Kunci "anon/publishable" memang boleh publik:
// keamanan data dijaga oleh RLS di database, bukan oleh kerahasiaan kunci.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const OWNER_EMAIL = (process.env.NEXT_PUBLIC_OWNER_EMAIL ?? "").trim();

/** true bila aplikasi dikonfigurasi memakai Supabase; selain itu memakai localStorage. */
export const isSupabaseConfigured = Boolean(URL && KEY && OWNER_EMAIL);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) throw new Error("Supabase belum dikonfigurasi");
  if (!client) {
    client = createClient(URL, KEY, {
      auth: {
        // Sesi login owner hilang saat tab/browser ditutup (sama seperti sebelumnya)
        storage: typeof window !== "undefined" ? window.sessionStorage : undefined,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}
