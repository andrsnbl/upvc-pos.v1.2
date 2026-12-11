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
import {
  hasOwnerPassword,
  isSessionActive,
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

interface ConfirmState {
  title: string;
  message: string;
  onYes: () => void;
}

interface StoreCtx {
  hydrated: boolean;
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
  addSale: (sale: Sale) => void;
  markSaleAsPaid: (id: string) => void;
  deleteSale: (id: string) => void;

  // Pengaturan
  saveSettings: (
    s: Pick<Settings, "storeName" | "minAreaSqm"> &
      Partial<Pick<Settings, "storeAddress" | "storePhone">>
  ) => void;
  resetDemo: () => void;

  // UI helpers
  toast: string | null;
  showToast: (msg: string) => void;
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

function loadDatabase(): Database {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.products && parsed.colors && parsed.glass && parsed.addons) {
        return {
          ...cloneDefault(),
          ...parsed,
          settings: { ...cloneDefault().settings, ...(parsed.settings || {}) },
          sales: parsed.sales || [],
        };
      }
    }
  } catch (e) {
    console.warn("Fallback ke default data:", e);
  }
  return cloneDefault();
}

const ENTITY_KEY = {
  product: "products",
  color: "colors",
  glass: "glass",
  addon: "addons",
} as const;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [db, setDb] = useState<Database>(() => cloneDefault());
  const [mode, setMode] = useState<Mode>("kasir");
  const [loginOpen, setLoginOpen] = useState(false);
  const [ownerAuthed, setOwnerAuthed] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Muat dari localStorage hanya di klien (hindari mismatch hidrasi SSR)
  useEffect(() => {
    setDb(loadDatabase());
    setHasPassword(hasOwnerPassword());
    setOwnerAuthed(isSessionActive());
    setHydrated(true);
  }, []);

  // Simpan setiap perubahan setelah hidrasi
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      console.warn("Gagal menyimpan ke localStorage:", e);
    }
  }, [db, hydrated]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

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
    setSessionActive(true);
    setOwnerAuthed(true);
    setLoginOpen(false);
    setMode("owner");
  }, []);

  const loginOwner = useCallback(
    async (password: string) => {
      const ok = await verifyOwnerPassword(password);
      if (ok) {
        finishLogin();
        showToast("Selamat datang, Owner.");
      }
      return ok;
    },
    [finishLogin, showToast]
  );

  const setupOwner = useCallback(
    async (password: string) => {
      await setOwnerPassword(password);
      setHasPassword(true);
      finishLogin();
      showToast("Kata sandi Owner dibuat. Anda sudah masuk.");
    },
    [finishLogin, showToast]
  );

  const changeOwnerPassword = useCallback(
    async (oldPw: string, newPw: string) => {
      if (!(await verifyOwnerPassword(oldPw))) return false;
      await setOwnerPassword(newPw);
      showToast("Kata sandi Owner berhasil diganti.");
      return true;
    },
    [showToast]
  );

  const logoutOwner = useCallback(() => {
    setSessionActive(false);
    setOwnerAuthed(false);
    setMode("kasir");
    showToast("Anda telah keluar dari mode Owner.");
  }, [showToast]);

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
      showToast(
        isEdit
          ? "Perubahan data berhasil disimpan & disinkronkan!"
          : "Item baru berhasil ditambahkan ke kalkulator!"
      );
    },
    [showToast]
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
          showToast(`"${label}" telah dihapus.`);
        }
      );
    },
    [db, openConfirm, showToast]
  );

  const addSale = useCallback((sale: Sale) => {
    setDb((d) => ({ ...d, sales: [sale, ...d.sales] }));
  }, []);

  const markSaleAsPaid = useCallback(
    (id: string) => {
      setDb((d) => ({
        ...d,
        sales: d.sales.map((s) =>
          s.id === id ? { ...s, status: "Lunas", dpPaid: s.grandTotal } : s
        ),
      }));
      showToast(`Transaksi ${id} ditandai LUNAS!`);
    },
    [showToast]
  );

  const deleteSale = useCallback(
    (id: string) => {
      openConfirm(
        "Hapus Data Transaksi",
        `Yakin ingin menghapus riwayat pesanan ${id}?`,
        () => {
          setDb((d) => ({ ...d, sales: d.sales.filter((s) => s.id !== id) }));
          showToast(`Transaksi ${id} dihapus.`);
        }
      );
    },
    [openConfirm, showToast]
  );

  const saveSettings = useCallback<StoreCtx["saveSettings"]>(
    ({ storeName, minAreaSqm, storeAddress, storePhone }) => {
      setDb((d) => ({
        ...d,
        settings: {
          ...d.settings,
          storeName,
          minAreaSqm,
          storeAddress: storeAddress ?? d.settings.storeAddress ?? "",
          storePhone: storePhone ?? d.settings.storePhone ?? "",
        },
      }));
      showToast("Pengaturan rumus & nama toko berhasil disimpan!");
    },
    [showToast]
  );

  const resetDemo = useCallback(() => {
    openConfirm(
      "Kembalikan Data Contoh",
      "Semua master data dan riwayat penjualan akan diganti dengan data contoh bawaan. Kata sandi Owner tidak berubah. Lanjutkan?",
      () => {
        setDb(cloneDefault());
        showToast("Data dikembalikan ke data contoh bawaan.");
      }
    );
  }, [openConfirm, showToast]);

  const value = useMemo<StoreCtx>(
    () => ({
      hydrated,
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
      addSale,
      markSaleAsPaid,
      deleteSale,
      saveSettings,
      resetDemo,
      toast,
      showToast,
      confirm,
      openConfirm,
      closeConfirm,
    }),
    [
      hydrated, db, mode, requestSwitchMode, ownerAuthed, hasPassword,
      loginOpen, loginOwner, setupOwner, changeOwnerPassword, logoutOwner,
      saveEntity, deleteEntity, addSale, markSaleAsPaid,
      deleteSale, saveSettings, resetDemo, toast, showToast, confirm,
      openConfirm, closeConfirm,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
