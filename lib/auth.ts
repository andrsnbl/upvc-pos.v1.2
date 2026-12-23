// Autentikasi Owner sisi-klien (tanpa server).
// Kata sandi disimpan sebagai hash + salt di localStorage; sesi login di sessionStorage
// (otomatis hilang saat tab/browser ditutup). Catatan: ini melindungi tampilan,
// bukan data. Untuk keamanan sungguhan gunakan Supabase Auth + RLS.

export const CRED_KEY = "upvc_owner_cred_v1";
export const SESSION_KEY = "upvc_owner_session_v1";
export const MIN_PASSWORD_LENGTH = 10;

// Pembatasan percobaan login. Disimpan di localStorage agar tidak reset saat
// modal ditutup atau halaman dimuat ulang. Ini hanya memperlambat salah ketik
// dan percobaan iseng lewat UI; siapa pun yang bisa membuka DevTools tetap
// dapat melewatinya (lihat catatan di atas).
export const LOCK_KEY = "upvc_owner_lock_v1";
export const MAX_ATTEMPTS = 5;
export const LOCK_SECONDS = 30;

interface LockState {
  fails: number;
  lockedUntil: number;
}

function readLock(): LockState {
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && Number.isFinite(v.fails) && Number.isFinite(v.lockedUntil)) {
        return { fails: Math.max(0, v.fails), lockedUntil: v.lockedUntil };
      }
    }
  } catch {
    /* abaikan */
  }
  return { fails: 0, lockedUntil: 0 };
}

function writeLock(s: LockState): void {
  try {
    if (s.fails === 0 && s.lockedUntil === 0) localStorage.removeItem(LOCK_KEY);
    else localStorage.setItem(LOCK_KEY, JSON.stringify(s));
  } catch {
    /* abaikan */
  }
}

/** Waktu (ms epoch) sampai kapan login terkunci; 0 jika tidak terkunci. */
export function getLockUntil(now: number = Date.now()): number {
  const { lockedUntil } = readLock();
  return lockedUntil > now ? lockedUntil : 0;
}

/** Jumlah percobaan gagal yang tercatat pada putaran saat ini. */
export function getFailCount(now: number = Date.now()): number {
  const s = readLock();
  // Kunci sudah berakhir: mulai putaran baru.
  if (s.lockedUntil !== 0 && s.lockedUntil <= now) return 0;
  return s.fails;
}

/** Catat satu percobaan gagal. Mengembalikan jumlah gagal dan waktu kunci (0 jika tidak terkunci). */
export function recordFailedLogin(now: number = Date.now()): { fails: number; lockedUntil: number } {
  const cur = readLock();
  const expired = cur.lockedUntil !== 0 && cur.lockedUntil <= now;
  const fails = (expired ? 0 : cur.fails) + 1;
  const lockedUntil = fails >= MAX_ATTEMPTS ? now + LOCK_SECONDS * 1000 : 0;
  writeLock({ fails, lockedUntil });
  return { fails, lockedUntil };
}

export function clearLoginFailures(): void {
  writeLock({ fails: 0, lockedUntil: 0 });
}

interface Credential {
  salt: string;
  hash: string;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Cadangan untuk konteks non-HTTPS (crypto.subtle tidak tersedia)
function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

function randomSalt(): string {
  try {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return toHex(arr.buffer);
  } catch {
    return cyrb53(String(Math.random()) + Date.now());
  }
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const data = new TextEncoder().encode(input);
      return "s256:" + toHex(await crypto.subtle.digest("SHA-256", data));
    }
  } catch {
    /* jatuh ke cadangan */
  }
  return "c53:" + cyrb53(input) + cyrb53(input, 7);
}

function readCred(): Credential | null {
  try {
    const raw = localStorage.getItem(CRED_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    return c && c.salt && c.hash ? (c as Credential) : null;
  } catch {
    return null;
  }
}

export function hasOwnerPassword(): boolean {
  return readCred() !== null;
}

export async function setOwnerPassword(password: string): Promise<void> {
  const salt = randomSalt();
  const hash = await hashPassword(password, salt);
  localStorage.setItem(CRED_KEY, JSON.stringify({ salt, hash }));
}

export async function verifyOwnerPassword(password: string): Promise<boolean> {
  const c = readCred();
  if (!c) return false;
  return (await hashPassword(password, c.salt)) === c.hash;
}

export function isSessionActive(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSessionActive(active: boolean): void {
  try {
    if (active) sessionStorage.setItem(SESSION_KEY, "1");
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* abaikan */
  }
}
