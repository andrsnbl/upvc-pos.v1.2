"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { formatRp } from "@/lib/format";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth";
import { buildSalesCsv } from "@/lib/csv";
import { fileToLogoDataUrl } from "@/lib/image";
import Logo from "./Logo";
import { backupFileName, buildBackup, parseBackup } from "@/lib/backup";
import type { CrudEntity, Sale } from "@/lib/types";
import CrudModal from "./CrudModal";
import NotaModal from "./NotaModal";
import { PasswordInput } from "./Modals";
import { ModalShell, btnGhost, btnPrimary, card, inputCls, labelCls } from "./ui";

type Tab = "products" | "colors" | "glass" | "addons" | "sales" | "settings";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "products", label: "Produk Set", icon: "M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm8-2v16M4 12h16" },
  { key: "colors", label: "Warna Profil", icon: "M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" },
  { key: "glass", label: "Variasi Kaca", icon: "M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm4 3l8 8m-8-2l6-6" },
  { key: "addons", label: "Aksesoris & Jasa", icon: "M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z" },
  { key: "sales", label: "Penjualan", icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" },
  { key: "settings", label: "Pengaturan", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z" },
];

const BTN_EDIT =
  "px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-600 text-slate-700 hover:text-white text-xs font-semibold transition";
const BTN_DEL =
  "px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-600 text-rose-600 hover:text-white text-xs font-semibold transition";

function Icon({ d, className = "w-4 h-4" }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

export default function OwnerView() {
  const {
    db, deleteEntity, markSaleAsPaid, deleteSale, saveSettings, resetDemo, clearSales,
    restoreBackup, showToast, changeOwnerPassword, logoutOwner, isRemote, setLogo,
  } = useStore();

  const backupInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoBusy, setLogoBusy] = useState(false);

  async function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // izinkan memilih berkas yang sama lagi
    if (!file) return;
    setLogoBusy(true);
    try {
      setLogo(await fileToLogoDataUrl(file));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memproses gambar.", 5000);
    } finally {
      setLogoBusy(false);
    }
  }
  const [tab, setTab] = useState<Tab>("products");
  const [crud, setCrud] = useState<{ entity: CrudEntity; id: string | null } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [printId, setPrintId] = useState<string | null>(null);

  const [searchProducts, setSearchProducts] = useState("");
  const [searchSales, setSearchSales] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [storeName, setStoreName] = useState(db.settings.storeName);
  const [minArea, setMinArea] = useState(String(db.settings.minAreaSqm));
  const [storeAddress, setStoreAddress] = useState(db.settings.storeAddress ?? "");
  const [storePhone, setStorePhone] = useState(db.settings.storePhone ?? "");

  // Ganti kata sandi
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    setStoreName(db.settings.storeName);
    setMinArea(String(db.settings.minAreaSqm));
    setStoreAddress(db.settings.storeAddress ?? "");
    setStorePhone(db.settings.storePhone ?? "");
  }, [db.settings.storeName, db.settings.minAreaSqm, db.settings.storeAddress, db.settings.storePhone]);

  // ---- KPI ----
  const dealSales = db.sales.filter((s) => s.status === "DP" || s.status === "Lunas");
  const totalOmzet = dealSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const totalReceivable = db.sales
    .filter((s) => s.status === "DP")
    .reduce((sum, s) => sum + Math.max(0, s.grandTotal - s.dpPaid), 0);
  const masterTotal = db.products.length + db.colors.length + db.glass.length + db.addons.length;

  const counts: Partial<Record<Tab, number>> = {
    products: db.products.length,
    colors: db.colors.length,
    glass: db.glass.length,
    addons: db.addons.length,
    sales: db.sales.length,
  };

  const filteredProducts = db.products.filter((p) => {
    const q = searchProducts.toLowerCase();
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const filteredSales = db.sales.filter((s) => {
    const q = searchSales.toLowerCase();
    const matchText = s.id.toLowerCase().includes(q) || s.customerName.toLowerCase().includes(q);
    const matchStatus = statusFilter === "ALL" || s.status === statusFilter;
    return matchText && matchStatus;
  });

  const detailSale = detailId ? db.sales.find((s) => s.id === detailId) : null;
  const printSale = printId ? db.sales.find((s) => s.id === printId) : null;

  function exportCsv() {
    const csv = buildSalesCsv(db.sales);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Rekap_Penjualan_uPVC_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("File CSV rekap penjualan berhasil diunduh!");
  }

  function downloadBackup() {
    const blob = new Blob([buildBackup(db)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Cadangan data berhasil diunduh. Simpan di tempat yang aman.");
  }

  async function onPickBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // izinkan memilih berkas yang sama lagi
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      showToast("Berkas terlalu besar untuk berkas cadangan.", 6000);
      return;
    }
    const result = parseBackup(await file.text());
    if (!result.ok) {
      showToast("Gagal memulihkan: " + result.error, 6000);
      return;
    }
    restoreBackup(result.db);
  }

  function submitSettings(e: React.FormEvent) {
    e.preventDefault();
    const name = storeName.trim();
    const min = parseFloat(minArea);
    if (!name) {
      showToast("Nama toko tidak boleh kosong.");
      return;
    }
    if (isNaN(min) || min < 0.1 || min > 10) {
      showToast("Luas minimum harus antara 0,1 dan 10 m².");
      return;
    }
    saveSettings({
      storeName: name,
      minAreaSqm: min,
      storeAddress: storeAddress.trim(),
      storePhone: storePhone.trim(),
    });
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError("");
    if (newPw.length < MIN_PASSWORD_LENGTH) {
      setPwError(`Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`);
      return;
    }
    if (newPw !== newPw2) {
      setPwError("Konfirmasi kata sandi baru tidak sama.");
      return;
    }
    setPwBusy(true);
    const ok = await changeOwnerPassword(oldPw, newPw);
    setPwBusy(false);
    if (!ok) {
      setPwError("Kata sandi lama salah.");
      return;
    }
    setOldPw("");
    setNewPw("");
    setNewPw2("");
  }

  const rowActions = (entity: CrudEntity, id: string, label: string) => (
    <div className="inline-flex items-center gap-1.5">
      <button type="button" onClick={() => setCrud({ entity, id })} className={BTN_EDIT}>Edit</button>
      <button type="button" onClick={() => deleteEntity(entity, id, label)} className={BTN_DEL}>Hapus</button>
    </div>
  );

  const addBtn = (entity: CrudEntity, label: string) => (
    <button type="button" onClick={() => setCrud({ entity, id: null })} className={btnPrimary}>
      + {label}
    </button>
  );

  return (
    <div className="flex-1 flex flex-col lg:flex-row bg-slate-50">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white border-r border-slate-200/70 flex-col justify-between p-4 sticky top-16 self-start h-[calc(100vh-4rem)]">
        <div className="space-y-5">
          <div className="px-2 pt-1">
            <h2 className="text-sm font-bold text-slate-900">Panel Owner</h2>
            <p className="text-[11px] text-slate-500">Kelola master data &amp; penjualan</p>
          </div>
          <nav className="space-y-1">
            {TABS.map((t, i) => (
              <div key={t.key}>
                {i === 4 && <div className="h-px bg-slate-100 my-3" />}
                <button
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition ${
                    tab === t.key
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon d={t.icon} className="w-[18px] h-[18px] shrink-0" />
                  <span className="flex-1 text-left">{t.label}</span>
                  {counts[t.key] !== undefined && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${tab === t.key ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>
                      {counts[t.key]}
                    </span>
                  )}
                </button>
              </div>
            ))}
          </nav>
        </div>
        <button
          type="button"
          onClick={logoutOwner}
          className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
        >
          <Icon d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          Keluar dari Owner
        </button>
      </aside>

      <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 space-y-5">
        {/* Navigasi mobile */}
        <div className="lg:hidden -mx-3 px-3 overflow-x-auto">
          <div className="flex gap-2 w-max pb-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                  tab === t.key ? "bg-indigo-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-600"
                }`}
              >
                {t.label}
              </button>
            ))}
            <button type="button" onClick={logoutOwner} className="px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap bg-white border border-rose-200 text-rose-600">
              Keluar
            </button>
          </div>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <Kpi label="Total Omzet" value={formatRp(totalOmzet)} sub="Transaksi DP & Lunas" tone="emerald" icon="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          <Kpi label="Pesanan Deal" value={`${dealSales.length} pesanan`} sub={`${db.sales.length} rekaman termasuk penawaran`} tone="indigo" icon="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          <Kpi label="Piutang DP" value={formatRp(totalReceivable)} sub="Menunggu pelunasan" tone="amber" icon="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          <Kpi label="Item Master" value={`${masterTotal} item`} sub="Produk, warna, kaca, aksesoris" tone="violet" icon="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </div>

        {/* PRODUK */}
        {tab === "products" && (
          <Section title="Master Paket Set Produk" desc="Daftar paket set (pintu, jendela, kusen) beserta harga dasar per m²." action={addBtn("product", "Tambah Produk")}>
            <input
              type="text"
              value={searchProducts}
              onChange={(e) => setSearchProducts(e.target.value)}
              placeholder="Cari nama produk set…"
              className={`${inputCls} sm:max-w-xs`}
            />
            <Table head={["Nama Produk Set", "Kategori", "Tipe / Daun", "Harga / m²", "Aksi"]} right={[3]} center={[4]}>
              {filteredProducts.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.desc || "-"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${p.category === "Pintu" ? "bg-indigo-50 text-indigo-700" : "bg-teal-50 text-teal-700"}`}>
                      {p.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{p.type} ({p.leaves} Daun)</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">{formatRp(p.pricePerSqm)}</td>
                  <td className="px-4 py-3 text-center">{rowActions("product", p.id, p.name)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        )}

        {/* WARNA */}
        {tab === "colors" && (
          <Section title="Master Warna Profil uPVC" desc="Pilihan warna profil beserta tambahan harga per m²." action={addBtn("color", "Tambah Warna")}>
            <Table head={["Preview", "Nama Warna", "Kode Hex", "Tambahan / m²", "Aksi"]} right={[3]} center={[4]}>
              {db.colors.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-4 py-3">
                    <span className="inline-block w-7 h-7 rounded-full border border-slate-300 shadow-sm" style={{ backgroundColor: c.hex }} />
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                  <td className="px-4 py-3 font-mono text-slate-500">{c.hex}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">+{formatRp(c.extraPerSqm)}</td>
                  <td className="px-4 py-3 text-center">{rowActions("color", c.id, c.name)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        )}

        {/* KACA */}
        {tab === "glass" && (
          <Section title="Master Variasi Kaca" desc="Tarif kaca dihitung otomatis dari luas ditagih." action={addBtn("glass", "Tambah Kaca")}>
            <Table head={["Jenis & Ketebalan Kaca", "Tarif Tambahan / m²", "Aksi"]} right={[1]} center={[2]}>
              {db.glass.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-4 py-3 font-semibold text-slate-900">{g.name}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">+{formatRp(g.pricePerSqm)}</td>
                  <td className="px-4 py-3 text-center">{rowActions("glass", g.id, g.name)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        )}

        {/* ADDON */}
        {tab === "addons" && (
          <Section title="Master Aksesoris & Jasa" desc="Item tambahan non-luasan yang dihitung per set/unit/titik." action={addBtn("addon", "Tambah Item")}>
            <Table head={["Nama Aksesoris / Jasa", "Satuan", "Harga Satuan", "Aksi"]} right={[2]} center={[3]}>
              {db.addons.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-4 py-3 font-semibold text-slate-900">{a.name}</td>
                  <td className="px-4 py-3 text-slate-600">per {a.unit}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">{formatRp(a.price)}</td>
                  <td className="px-4 py-3 text-center">{rowActions("addon", a.id, a.name)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        )}

        {/* PENJUALAN */}
        {tab === "sales" && (
          <Section
            title="Rekap Penjualan & Pelunasan"
            desc="Transaksi dari layar Kasir otomatis masuk ke sini."
            action={
              <button type="button" onClick={exportCsv} className={btnGhost}>
                <Icon d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                Unduh CSV
              </button>
            }
          >
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={searchSales}
                onChange={(e) => setSearchSales(e.target.value)}
                placeholder="Cari No. Nota atau nama pelanggan…"
                className={`${inputCls} flex-1 min-w-[200px]`}
              />
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} w-auto`}>
                <option value="ALL">Semua Status</option>
                <option value="DP">DP (Belum Lunas)</option>
                <option value="Lunas">Lunas</option>
                <option value="Penawaran">Penawaran</option>
              </select>
            </div>
            <Table head={["No. Nota", "Pelanggan", "Status", "Total", "Sisa Tagihan", "Aksi"]} right={[3, 4]} center={[5]}>
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">Belum ada data transaksi yang cocok.</td>
                </tr>
              ) : (
                filteredSales.map((s) => {
                  const remaining = s.status === "DP" ? Math.max(0, s.grandTotal - s.dpPaid) : 0;
                  const badge =
                    s.status === "Lunas"
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                      : s.status === "DP"
                      ? "bg-amber-50 text-amber-700 ring-amber-600/20"
                      : "bg-slate-100 text-slate-600 ring-slate-500/20";
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-indigo-700">{s.id}</div>
                        <div className="text-[11px] text-slate-500">{s.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{s.customerName}</div>
                        <div className="text-[11px] text-slate-500">{s.customerPhone} · {s.items.length} item</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset ${badge}`}>{s.status}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">{formatRp(s.grandTotal)}</td>
                      <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${remaining > 0 ? "text-amber-600" : "text-slate-300"}`}>
                        {remaining > 0 ? formatRp(remaining) : "—"}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" onClick={() => setDetailId(s.id)} className={BTN_EDIT}>Detail</button>
                          <button type="button" onClick={() => setPrintId(s.id)} className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-xs font-semibold transition">Cetak</button>
                          {s.status !== "Lunas" && (
                            <button type="button" onClick={() => markSaleAsPaid(s.id)} className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-semibold transition">Lunaskan</button>
                          )}
                          <button type="button" onClick={() => deleteSale(s.id)} className={BTN_DEL} aria-label="Hapus transaksi">✕</button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </Table>
          </Section>
        )}

        {/* PENGATURAN */}
        {tab === "settings" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 max-w-5xl">
            <section className={`${card} p-5 sm:p-6 space-y-4`}>
              <div>
                <h3 className="text-base font-bold text-slate-900">Identitas Toko &amp; Rumus</h3>
                <p className="text-xs text-slate-500 mt-0.5">Tampil di header dan nota, serta menentukan aturan luas minimum.</p>
              </div>
              <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <Logo logo={db.settings.logo} name={db.settings.storeName} className="w-16 h-16 shrink-0" />
                <div className="min-w-0 space-y-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800">Logo Toko</div>
                    <p className="text-[11px] text-slate-500">
                      PNG, JPG, atau WebP (maks 5 MB). Otomatis diperkecil. Tampil di header dan nota.
                    </p>
                  </div>
                  <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={onPickLogo} className="hidden" aria-label="Pilih berkas logo" />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={logoBusy} onClick={() => logoInputRef.current?.click()} className={btnGhost}>
                      {logoBusy ? "Memproses…" : db.settings.logo ? "Ganti Logo…" : "Unggah Logo…"}
                    </button>
                    {db.settings.logo && (
                      <button type="button" onClick={() => setLogo(null)} className={btnGhost}>
                        Hapus Logo
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <form onSubmit={submitSettings} className="space-y-4">
                <div>
                  <label className={labelCls}>Nama Toko</label>
                  <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Alamat Toko (tampil di nota)</label>
                  <input type="text" value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} placeholder="Jl. Contoh No. 1, Medan" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>No. Telp / WhatsApp (tampil di nota)</label>
                  <input type="text" value={storePhone} onChange={(e) => setStorePhone(e.target.value)} placeholder="0812-xxxx-xxxx" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Batas Luas Minimum Penagihan (m²)</label>
                  <input type="number" step="0.05" min="0.1" max="10" required value={minArea} onChange={(e) => setMinArea(e.target.value)} className={inputCls} />
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Contoh: jika diisi <strong>1.00</strong>, jendela 50×60 cm (0,30 m²) ditagih sebagai 1,00 m².
                  </p>
                </div>
                <button type="submit" className={btnPrimary}>Simpan Pengaturan</button>
              </form>
            </section>

            <div className="space-y-5">
              <section className={`${card} p-5 sm:p-6 space-y-4`}>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Keamanan</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Ganti kata sandi untuk masuk ke panel Owner.</p>
                </div>
                <form onSubmit={submitPassword} className="space-y-3.5">
                  <div>
                    <label className={labelCls}>Kata sandi lama</label>
                    <PasswordInput value={oldPw} onChange={setOldPw} autoComplete="current-password" />
                  </div>
                  <div>
                    <label className={labelCls}>Kata sandi baru</label>
                    <PasswordInput value={newPw} onChange={setNewPw} placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`} autoComplete="new-password" />
                  </div>
                  <div>
                    <label className={labelCls}>Ulangi kata sandi baru</label>
                    <PasswordInput value={newPw2} onChange={setNewPw2} autoComplete="new-password" />
                  </div>
                  {pwError && (
                    <p role="alert" className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">{pwError}</p>
                  )}
                  <button type="submit" disabled={pwBusy || !oldPw || !newPw} className={btnPrimary}>
                    {pwBusy ? "Memproses…" : "Ganti Kata Sandi"}
                  </button>
                </form>
              </section>

              <section className={`${card} p-5 sm:p-6 space-y-3`}>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Data &amp; Cadangan</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isRemote
                      ? "Data tersimpan di database Supabase dan dipakai bersama semua perangkat. Tetap unduh cadangan secara berkala; \"Pulihkan\" akan menimpa seluruh data di database."
                      : "Data tersimpan hanya di browser ini. Unduh cadangan secara berkala (misalnya setiap akhir hari) agar riwayat penjualan tidak hilang jika data browser terhapus."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={downloadBackup} className={btnPrimary}>
                    Unduh Cadangan (JSON)
                  </button>
                  <button type="button" onClick={() => backupInputRef.current?.click()} className={btnGhost}>
                    Pulihkan dari Cadangan…
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={onPickBackup}
                    className="hidden"
                  />
                </div>
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="text-xs text-slate-500">
                    Hapus seluruh riwayat transaksi untuk mulai dari nol (master data produk, warna, kaca, dan aksesoris tetap).
                  </p>
                  <button type="button" onClick={clearSales} className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition">
                    Hapus Semua Riwayat Transaksi
                  </button>
                </div>
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="text-xs text-slate-500">Kembalikan master data dan riwayat penjualan ke data contoh bawaan.</p>
                  <button type="button" onClick={resetDemo} className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition">
                    Kembalikan Data Contoh
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {crud && (
        <CrudModal key={`${crud.entity}-${crud.id ?? "new"}`} entity={crud.entity} editId={crud.id} onClose={() => setCrud(null)} />
      )}

      {detailSale && (
        <SaleDetailModal
          sale={detailSale}
          onClose={() => setDetailId(null)}
          onPrint={() => {
            setDetailId(null);
            setPrintId(detailSale.id);
          }}
        />
      )}

      {printSale && <NotaModal sale={printSale} onClose={() => setPrintId(null)} />}
    </div>
  );
}

const TONES = {
  emerald: "bg-emerald-50 text-emerald-600",
  indigo: "bg-indigo-50 text-indigo-600",
  amber: "bg-amber-50 text-amber-600",
  violet: "bg-violet-50 text-violet-600",
} as const;

function Kpi({ label, value, sub, tone, icon }: { label: string; value: string; sub: string; tone: keyof typeof TONES; icon: string }) {
  return (
    <div className={`${card} p-4`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${TONES[tone]}`}>
          <Icon d={icon} />
        </span>
      </div>
      <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-2 truncate">{value}</div>
      <span className="text-[11px] text-slate-400 mt-0.5 block truncate">{sub}</span>
    </div>
  );
}

function Section({ title, desc, action, children }: { title: string; desc: string; action: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`${card} p-4 sm:p-6 space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{desc}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Table({ head, right = [], center = [], children }: { head: string[]; right?: number[]; center?: number[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/80">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wide">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-3 font-semibold ${right.includes(i) ? "text-right" : ""} ${center.includes(i) ? "text-center" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function SaleDetailModal({ sale: s, onClose, onPrint }: { sale: Sale; onClose: () => void; onPrint: () => void }) {
  const remaining = s.status === "DP" ? Math.max(0, s.grandTotal - s.dpPaid) : 0;
  return (
    <ModalShell title={`Nota ${s.id}`} subtitle={`${s.customerName} · ${s.date} · ${s.status}`} onClose={onClose} maxW="max-w-lg">
      <div className="space-y-3 text-xs">
        <p className="text-slate-500">WA: {s.customerPhone}</p>
        {s.items.map((it, idx) => (
          <div key={idx} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
            <div className="font-bold text-slate-900">{idx + 1}. {it.productName} <span className="text-slate-500 font-medium">({it.qty} unit)</span></div>
            <div className="text-slate-600">
              {it.widthCm}×{it.heightCm} cm ({Number(it.billedArea).toFixed(2)} m²) · {it.colorName} · {it.glassName}
            </div>
            {it.addonsSummary !== "-" && <div className="text-slate-500">Tambahan: {it.addonsSummary}</div>}
            <div className="text-right font-extrabold text-slate-900 pt-1">{formatRp(it.subtotal)}</div>
          </div>
        ))}
        <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-1">
          <div className="flex justify-between text-slate-700"><span>Total Tagihan</span><span className="font-extrabold text-slate-900">{formatRp(s.grandTotal)}</span></div>
          <div className="flex justify-between text-emerald-700"><span>Sudah Dibayar</span><span className="font-semibold">{formatRp(s.dpPaid)}</span></div>
          <div className="flex justify-between text-amber-700"><span>Sisa Tagihan</span><span className="font-extrabold">{formatRp(remaining)}</span></div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 pt-4">
        <button type="button" onClick={onClose} className={btnGhost}>Tutup</button>
        <button type="button" onClick={onPrint} className={btnPrimary}>Cetak Nota</button>
      </div>
    </ModalShell>
  );
}
