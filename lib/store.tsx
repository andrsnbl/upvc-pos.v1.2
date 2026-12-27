"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { STORAGE_KEY, cloneDefault } from "./defaultData";
import { nextInvoiceId } from "./invoice";
import { isValidLogo } from "./image";
import { OWNER_EMAIL, getSupabase, isSupabaseConfigured } from "./supabase";
import * as remote from "./remote";
import { clearDeviceToken, getDeviceToken, setDeviceToken } from "./device";
import {
  clearLoginFailures,
  getLockUntil,
  hasOwnerPassword,
  isSessionActive,
  recordFailedLogin,
  setOwnerPassword,
  setSessionActive,
  verifyOwnerPassword,
} from "./auth";
import type {
  Addon,
  ColorOption,
  CrudEntity,
  Database,
  GlassOption,
  Product,
  Sale,
  Settings,
} from "./types";

type Mode = "kasir" | "owner";
export type DeviceState = "checking" | "enrolled" | "none";
export interface CashierRef {
  id: string;
  name: string;
}

interface ConfirmState {
  title: string;
  message: string;
  onYes: () => void;
}

interface StoreCtx {
  hydrated: boolean;
  /** true bila data disimpan di Supabase (bukan localStorage). */
  isRemote: boolean;
  /** Pesan galat bila data awal gagal dimuat dari server. */
  loadError: string | null;
  reload: () => void;
  // Perangkat kasir (hanya mode Supabase)
  deviceState: DeviceState;
  deviceName: string;
  cashiers: CashierRef[];
  /** Daftarkan perangkat ini dengan kode dari Owner. */
  enrollDevice: (code: string, name: string) => Promise<{ ok: boolean; message: string }>;
  /** Owner mendaftarkan perangkat yang sedang dipakai, tanpa kode. */
  ownerRegisterDevice: (name: string) => Promise<boolean>;
  db: Database;
  mode: Mode;
  requestSwitchMode: (m: Mode) => void;
  // Autentikasi Owner
  ownerAuthed: boolean;
  hasPassword: boolean;
  loginOpen: boolean;
  closeLogin: () => void;
  loginOwner: (password: string) => Promise<boolean>;
  setupOwner: (password: string) => Promise<void>;
  changeOwnerPassword: (oldPw: string, newPw: string) => Promise<boolean>;
  logoutOwner: () => void;

  // CRUD master data
  saveEntity: (
    entity: CrudEntity,
    payload: Product | ColorOption | GlassOption | Addon,
    isEdit: boolean
  ) => void;
  deleteEntity: (entity: CrudEntity, id: string, label: string) => void;

  // Penjualan
  /** Simpan transaksi baru; mengembalikan transaksi dengan nomor nota final, atau null bila gagal. */
  createSale: (sale: Sale, auth?: { cashierId: string; pin: string }) => Promise<Sale | null>;
  markSaleAsPaid: (id: string) => void;
  deleteSale: (id: string) => void;

  // Pengaturan
  /** Ganti logo toko (data URL dari lib/image.ts), atau null untuk memakai ikon bawaan. */
  setLogo: (logo: string | null) => void;
  saveSettings: (
    s: Pick<Settings, "storeName" | "minAreaSqm"> &
      Partial<Pick<Settings, "storeAddress" | "storePhone">>
  ) => void;
  resetDemo: () => void;
  clearSales: () => void;
  restoreBackup: (next: Database) => void;

  // UI helpers
  toast: string | null;
  showToast: (msg: string, ms?: number) => void;
  confirm: ConfirmState | null;
  openConfirm: (title: string, message: string, onYes: () => void) => void;
  closeConfirm: () => void;
}

const Ctx = createContext<StoreCtx | null>(null);

export function useStore(): StoreCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useStore harus dipakai di dalam <StoreProvider>");
  return c;
}

// Simpan salinan data yang tidak bisa dibaca agar tidak tertimpa data contoh
// pada penyimpanan berikutnya (masih bisa dipulihkan manual lewat devtools).
function stashUnreadable(raw: string) {
  try {
    localStorage.setItem(`${STORAGE_KEY}_rusak_${Date.now()}`, raw);
  } catch {
    /* abaikan */
  }
}

function loadDatabase(): Database {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        Array.isArray(parsed.products) &&
        Array.isArray(parsed.colors) &&
        Array.isArray(parsed.glass) &&
        Array.isArray(parsed.addons)
      ) {
        return {
          ...cloneDefault(),
          ...parsed,
          settings: sanitizeSettings({ ...cloneDefault().settings, ...(parsed.settings || {}) }),
          sales: Array.isArray(parsed.sales) ? parsed.sales : [],
        };
      }
      stashUnreadable(raw);
    }
  } catch (e) {
    console.warn("Fallback ke default data:", e);
    if (raw) stashUnreadable(raw);
  }
  return cloneDefault();
}

const ENTITY_KEY = {
  product: "products",
  color: "colors",
  glass: "glass",
  addon: "addons",
} as const;

const REMOTE = isSupabaseConfigured;

/** Buang logo yang tidak valid (data rusak/terlalu besar) agar tidak merusak tampilan. */
function sanitizeSettings(s: Settings): Settings {
  if (s.logo === undefined || isValidLogo(s.logo)) return s;
  const { logo: _bad, ...rest } = s;
  void _bad;
  return rest;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : "Terjadi kesalahan tak dikenal.";
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [db, setDb] = useState<Database>(() => cloneDefault());
  const [mode, setMode] = useState<Mode>("kasir");
  const [loginOpen, setLoginOpen] = useState(false);
  const [ownerAuthed, setOwnerAuthed] = useState(false);
  const [hasPassword, setHasPassword] = useState(REMOTE);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deviceState, setDeviceState] = useState<DeviceState>(REMOTE ? "checking" : "enrolled");
  const [deviceName, setDeviceName] = useState("");
  const [cashiers, setCashiers] = useState<CashierRef[]>([]);
  const tokenRef = useRef<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ownerRef = useRef(false);

  const showToast = useCallback((msg: string, ms = 3000) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);

  const dropDevice = useCallback(() => {
    clearDeviceToken();
    tokenRef.current = null;
    setDeviceState("none");
    setDeviceName("");
    setCashiers([]);
  }, []);

  // Muat ulang dari server (mode Supabase). Owner membaca tabel (RLS); kasir lewat token perangkat.
  const reload = useCallback(async () => {
    if (!REMOTE) return;
    try {
      if (ownerRef.current) {
        const [master, sales] = await Promise.all([remote.loadMaster(), remote.loadSales()]);
        let list: CashierRef[] = [];
        try {
          list = (await remote.ownerListCashiers()).filter((c) => c.active).map((c) => ({ id: c.id, name: c.name }));
        } catch {
          /* daftar kasir tidak kritis untuk panel Owner */
        }
        setCashiers(list);
        setDb({ ...master, sales });
        setDeviceState(tokenRef.current ? "enrolled" : "none");
      } else if (tokenRef.current) {
        const b = await remote.bootstrapKasir(tokenRef.current);
        setDb({ ...b.master, sales: [] });
        setCashiers(b.cashiers);
        setDeviceName(b.deviceName);
        setDeviceState("enrolled");
      } else {
        setDeviceState("none");
      }
      setLoadError(null);
    } catch (e) {
      if (e instanceof remote.DeviceInvalidError) {
        dropDevice();
        setLoadError(null);
        return;
      }
      console.warn(e);
      setLoadError(errText(e));
    }
  }, [dropDevice]);
  const reloadVoid = useCallback(() => {
    void reload();
  }, [reload]);

  // Jalankan penulisan ke server; bila gagal beri tahu & sinkronkan ulang dari server.
  const persist = useCallback(
    async (fn: () => Promise<void>): Promise<boolean> => {
      try {
        await fn();
        return true;
      } catch (e) {
        showToast(errText(e), 7000);
        void reload();
        return false;
      }
    },
    [reload, showToast]
  );

  // Muat data awal hanya di klien (hindari mismatch hidrasi SSR)
  useEffect(() => {
    if (!REMOTE) {
      setDb(loadDatabase());
      setHasPassword(hasOwnerPassword());
      setOwnerAuthed(isSessionActive());
      setHydrated(true);
      return;
    }
    let cancelled = false;
    tokenRef.current = getDeviceToken();
    (async () => {
      let owner = false;
      try {
        owner = await remote.isOwnerRemote(); // memakai sesi login yang masih ada di tab ini
      } catch {
        /* abaikan: dianggap kasir */
      }
      if (cancelled) return;
      ownerRef.current = owner;
      setOwnerAuthed(owner);
      await reload();
      if (!cancelled) setHydrated(true);
    })();

    const { data: sub } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        ownerRef.current = false;
        setOwnerAuthed(false);
        setMode("kasir");
        setDb((d) => ({ ...d, sales: [] }));
        void reload();
      }
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [reload]);

  // Isi terakhir yang kita tulis / terima dari penyimpanan (cegah tulis ulang
  // yang sama dan saling-balas antar-tab). Hanya untuk mode localStorage.
  const lastSaved = useRef<string | null>(null);
  const saveFailed = useRef(false);

  // Simpan setiap perubahan setelah hidrasi
  useEffect(() => {
    if (REMOTE || !hydrated) return;
    try {
      const json = JSON.stringify(db);
      if (json === lastSaved.current) return;
      localStorage.setItem(STORAGE_KEY, json);
      lastSaved.current = json;
      saveFailed.current = false;
    } catch (e) {
      console.warn("Gagal menyimpan ke localStorage:", e);
      if (!saveFailed.current) {
        saveFailed.current = true;
        showToast(
          "PERINGATAN: data gagal disimpan di browser (penyimpanan penuh/diblokir). Segera unduh cadangan di Panel Owner → Pengaturan.",
          9000
        );
      }
    }
  }, [db, hydrated, showToast]);

  // Sinkron antar-tab/jendela (mode localStorage): perubahan dari tab lain dimuat
  // ke tab ini, sehingga tab lama tidak menimpa data terbaru dengan data usang.
  useEffect(() => {
    if (REMOTE || !hydrated) return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== localStorage || e.key !== STORAGE_KEY) return;
      if (e.newValue === null || e.newValue === lastSaved.current) return;
      lastSaved.current = e.newValue;
      setDb(loadDatabase());
      showToast("Data diperbarui dari tab/jendela lain.");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [hydrated, showToast]);

  const requestSwitchMode = useCallback(
    (m: Mode) => {
      if (m === "kasir") {
        setMode("kasir");
        return;
      }
      if (ownerAuthed) setMode("owner");
      else setLoginOpen(true);
    },
    [ownerAuthed]
  );

  const finishLogin = useCallback(() => {
    if (!REMOTE) setSessionActive(true);
    ownerRef.current = true;
    setOwnerAuthed(true);
    setLoginOpen(false);
    setMode("owner");
  }, []);

  const loginOwner = useCallback(
    async (password: string) => {
      if (getLockUntil() > 0) return false; // masih terkunci, jangan diperiksa
      let ok: boolean;
      try {
        ok = REMOTE
          ? await remote.signInOwner(OWNER_EMAIL, password)
          : await verifyOwnerPassword(password);
      } catch (e) {
        showToast(errText(e), 6000);
        return false;
      }
      if (ok) {
        clearLoginFailures();
        if (REMOTE) {
          ownerRef.current = true; // dari sini reload() membaca sebagai Owner
          await reload();
        }
        finishLogin();
        showToast("Selamat datang, Owner.");
      } else {
        recordFailedLogin();
      }
      return ok;
    },
    [finishLogin, reload, showToast]
  );

  const setupOwner = useCallback(
    async (password: string) => {
      if (REMOTE) return; // akun owner dibuat di Supabase Auth, bukan di aplikasi
      await setOwnerPassword(password);
      setHasPassword(true);
      finishLogin();
      showToast("Kata sandi Owner dibuat. Anda sudah masuk.");
    },
    [finishLogin, showToast]
  );

  const changeOwnerPassword = useCallback(
    async (oldPw: string, newPw: string) => {
      if (REMOTE) {
        if (getLockUntil() > 0) return false;
        if (!(await remote.signInOwner(OWNER_EMAIL, oldPw))) {
          recordFailedLogin();
          return false;
        }
        if (!(await remote.changePasswordRemote(newPw))) {
          showToast("Gagal mengganti kata sandi di server.", 6000);
          return false;
        }
        clearLoginFailures();
        showToast("Kata sandi Owner berhasil diganti.");
        return true;
      }
      if (!(await verifyOwnerPassword(oldPw))) return false;
      await setOwnerPassword(newPw);
      showToast("Kata sandi Owner berhasil diganti.");
      return true;
    },
    [showToast]
  );

  const logoutOwner = useCallback(() => {
    if (REMOTE) {
      void remote.signOutOwner().catch(() => undefined);
      setDb((d) => ({ ...d, sales: [] }));
    } else {
      setSessionActive(false);
    }
    ownerRef.current = false;
    setOwnerAuthed(false);
    setMode("kasir");
    if (REMOTE) void reload();
    showToast("Anda telah keluar dari mode Owner.");
  }, [reload, showToast]);

  const enrollDevice = useCallback<StoreCtx["enrollDevice"]>(
    async (code, name) => {
      try {
        const r = await remote.enrollDevice(code, name);
        if (!r.ok) return { ok: false, message: r.message };
        setDeviceToken(r.token);
        tokenRef.current = r.token;
        await reload();
        showToast("Perangkat berhasil didaftarkan.");
        return { ok: true, message: "ok" };
      } catch (e) {
        return { ok: false, message: errText(e) };
      }
    },
    [reload, showToast]
  );

  const ownerRegisterDevice = useCallback(
    async (name: string) => {
      try {
        const token = await remote.ownerRegisterDevice(name);
        setDeviceToken(token);
        tokenRef.current = token;
        await reload();
        showToast("Perangkat ini terdaftar sebagai perangkat kasir.");
        return true;
      } catch (e) {
        showToast(errText(e), 6000);
        return false;
      }
    },
    [reload, showToast]
  );

  const saveEntity = useCallback<StoreCtx["saveEntity"]>(
    (entity, payload, isEdit) => {
      const key = ENTITY_KEY[entity];
      setDb((d) => {
        const list = d[key] as { id: string }[];
        const next = isEdit
          ? list.map((x) => (x.id === payload.id ? payload : x))
          : [...list, payload];
        return { ...d, [key]: next } as Database;
      });
      if (REMOTE) void persist(() => remote.upsertEntity(entity, payload));
      showToast(
        isEdit
          ? "Perubahan data berhasil disimpan & disinkronkan!"
          : "Item baru berhasil ditambahkan ke kalkulator!"
      );
    },
    [persist, showToast]
  );

  const closeConfirm = useCallback(() => setConfirm(null), []);

  const openConfirm = useCallback(
    (title: string, message: string, onYes: () => void) =>
      setConfirm({ title, message, onYes }),
    []
  );

  const deleteEntity = useCallback<StoreCtx["deleteEntity"]>(
    (entity, id, label) => {
      const key = ENTITY_KEY[entity];
      if (db[key].length <= 1 && entity !== "addon") {
        showToast("Minimal harus menyisakan 1 data master aktif.");
        return;
      }
      openConfirm(
        "Hapus Master Data",
        `Hapus "${label}" dari daftar master toko?`,
        () => {
          setDb((d) => ({
            ...d,
            [key]: (d[key] as { id: string }[]).filter((x) => x.id !== id),
          }) as Database);
          if (REMOTE) void persist(() => remote.removeEntity(entity, id));
          showToast(`"${label}" telah dihapus.`);
        }
      );
    },
    [db, openConfirm, persist, showToast]
  );

  const createSale = useCallback(
    async (sale: Sale, auth?: { cashierId: string; pin: string }): Promise<Sale | null> => {
      if (REMOTE) {
        const token = tokenRef.current;
        if (!token || !auth) {
          showToast("Perangkat belum terdaftar atau kasir belum dipilih.", 6000);
          return null;
        }
        try {
          const saved = await remote.createSaleDevice(sale, token, auth.cashierId, auth.pin);
          if (ownerRef.current) setDb((d) => ({ ...d, sales: [saved, ...d.sales] }));
          return saved;
        } catch (e) {
          if (e instanceof remote.DeviceInvalidError) {
            dropDevice();
            showToast(e.message, 8000);
            return null;
          }
          showToast(errText(e), 7000);
          return null;
        }
      }
      const saved: Sale = { ...sale, id: nextInvoiceId(db.sales) };
      setDb((d) => ({ ...d, sales: [saved, ...d.sales] }));
      return saved;
    },
    [db.sales, dropDevice, showToast]
  );

  const markSaleAsPaid = useCallback(
    (id: string) => {
      const target = db.sales.find((s) => s.id === id);
      setDb((d) => ({
        ...d,
        sales: d.sales.map((s) =>
          s.id === id ? { ...s, status: "Lunas", dpPaid: s.grandTotal } : s
        ),
      }));
      if (REMOTE && target) void persist(() => remote.markPaidRemote(id, target.grandTotal));
      showToast(`Transaksi ${id} ditandai LUNAS!`);
    },
    [db.sales, persist, showToast]
  );

  const deleteSale = useCallback(
    (id: string) => {
      openConfirm(
        "Hapus Data Transaksi",
        `Yakin ingin menghapus riwayat pesanan ${id}?`,
        () => {
          setDb((d) => ({ ...d, sales: d.sales.filter((s) => s.id !== id) }));
          if (REMOTE) void persist(() => remote.deleteSaleRemote(id));
          showToast(`Transaksi ${id} dihapus.`);
        }
      );
    },
    [openConfirm, persist, showToast]
  );

  const saveSettings = useCallback<StoreCtx["saveSettings"]>(
    ({ storeName, minAreaSqm, storeAddress, storePhone }) => {
      const next: Settings = {
        ...db.settings,
        storeName,
        minAreaSqm,
        storeAddress: storeAddress ?? db.settings.storeAddress ?? "",
        storePhone: storePhone ?? db.settings.storePhone ?? "",
      };
      setDb((d) => ({ ...d, settings: next }));
      if (REMOTE) void persist(() => remote.saveSettingsRemote(next));
      showToast("Pengaturan rumus & nama toko berhasil disimpan!");
    },
    [db.settings, persist, showToast]
  );

  const setLogo = useCallback(
    (logo: string | null) => {
      const { logo: _old, ...rest } = db.settings;
      void _old;
      const next: Settings = logo ? { ...rest, logo } : rest;
      setDb((d) => ({ ...d, settings: next }));
      if (REMOTE) void persist(() => remote.saveSettingsRemote(next));
      showToast(logo ? "Logo toko diperbarui." : "Logo dihapus. Memakai ikon bawaan.");
    },
    [db.settings, persist, showToast]
  );

  const clearSales = useCallback(() => {
    openConfirm(
      "Hapus Semua Riwayat Transaksi",
      REMOTE
        ? "Seluruh riwayat transaksi akan dihapus permanen dari database dan nomor nota dimulai lagi dari awal. Master data tidak berubah. Sangat disarankan mengunduh cadangan terlebih dahulu. Lanjutkan?"
        : "Seluruh riwayat transaksi akan dihapus permanen dan nomor nota dimulai lagi dari awal. Master data tidak berubah. Sangat disarankan mengunduh cadangan terlebih dahulu. Lanjutkan?",
      () => {
        setDb((d) => ({ ...d, sales: [] }));
        if (REMOTE) void persist(() => remote.clearSalesRemote());
        showToast("Seluruh riwayat transaksi dihapus.");
      }
    );
  }, [openConfirm, persist, showToast]);

  const resetDemo = useCallback(() => {
    openConfirm(
      "Kembalikan Data Contoh",
      REMOTE
        ? "Master data akan diganti dengan data contoh bawaan dan SEMUA riwayat transaksi dihapus dari database. Disarankan mengunduh cadangan terlebih dahulu. Lanjutkan?"
        : "Semua master data dan riwayat penjualan akan diganti dengan data contoh bawaan. Kata sandi Owner tidak berubah. Disarankan mengunduh cadangan terlebih dahulu. Lanjutkan?",
      () => {
        if (REMOTE) {
          void (async () => {
            const ok = await persist(() =>
              remote.replaceAllRemote({ ...cloneDefault(), sales: [] })
            );
            if (ok) {
              await reload();
              showToast("Data dikembalikan ke data contoh bawaan.");
            }
          })();
          return;
        }
        setDb(cloneDefault());
        showToast("Data dikembalikan ke data contoh bawaan.");
      }
    );
  }, [openConfirm, persist, reload, showToast]);

  const restoreBackup = useCallback(
    (next: Database) => {
      openConfirm(
        "Pulihkan dari Cadangan",
        `Master data dan ${db.sales.length} transaksi saat ini akan diganti dengan isi cadangan (${next.sales.length} transaksi). ${
          REMOTE ? "Data di database akan ditimpa." : "Kata sandi Owner tidak berubah."
        } Lanjutkan?`,
        () => {
          if (REMOTE) {
            void (async () => {
              const ok = await persist(() => remote.replaceAllRemote(next));
              if (ok) {
                await reload();
                showToast("Data berhasil dipulihkan dari cadangan.");
              }
            })();
            return;
          }
          setDb(next);
          showToast("Data berhasil dipulihkan dari cadangan.");
        }
      );
    },
    [db.sales.length, openConfirm, persist, reload, showToast]
  );

  const value = useMemo<StoreCtx>(
    () => ({
      hydrated,
      isRemote: REMOTE,
      loadError,
      reload: reloadVoid,
      deviceState,
      deviceName,
      cashiers,
      enrollDevice,
      ownerRegisterDevice,
      db,
      mode,
      requestSwitchMode,
      ownerAuthed,
      hasPassword,
      loginOpen,
      closeLogin: () => setLoginOpen(false),
      loginOwner,
      setupOwner,
      changeOwnerPassword,
      logoutOwner,
      saveEntity,
      deleteEntity,
      createSale,
      markSaleAsPaid,
      deleteSale,
      saveSettings,
      setLogo,
      resetDemo,
      clearSales,
      restoreBackup,
      toast,
      showToast,
      confirm,
      openConfirm,
      closeConfirm,
    }),
    [
      hydrated, loadError, reloadVoid, deviceState, deviceName, cashiers, enrollDevice, ownerRegisterDevice, db, mode, requestSwitchMode, ownerAuthed, hasPassword,
      loginOpen, loginOwner, setupOwner, changeOwnerPassword, logoutOwner,
      saveEntity, deleteEntity, createSale, markSaleAsPaid,
      deleteSale, saveSettings, setLogo, resetDemo, clearSales, restoreBackup, toast, showToast,
      confirm, openConfirm, closeConfirm,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
