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
import StaffPanel from "./StaffPanel";
import NotaModal from "./NotaModal";
import { PasswordInput } from "./Modals";
import Icon, { type IconName } from "./Icon";
import { daysAgo, dailyOmzet, omzetByCashier, periodStats, remainingOf, saleTime, waNumber, type Period } from "@/lib/stats";
import { ModalShell, btnGhost, btnPrimary, card, inputCls, labelCls } from "./ui";

type Tab = "overview" | "sales" | "products" | "colors" | "glass" | "addons" | "staff" | "settings";

const NAV: { group: string; items: { key: Tab; label: string; icon: IconName }[] }[] = [
  { group: "", items: [
    { key: "overview", label: "Ringkasan", icon: "home" },
    { key: "sales", label: "Penjualan", icon: "receipt" },
  ] },
  { group: "MASTER DATA", items: [
    { key: "products", label: "Produk set", icon: "box" },
    { key: "colors", label: "Warna profil", icon: "palette" },
    { key: "glass", label: "Variasi kaca", icon: "glass" },
    { key: "addons", label: "Aksesoris & jasa", icon: "wrench" },
  ] },
  { group: "SISTEM", items: [
    { key: "staff", label: "Kasir & perangkat", icon: "user" },
    { key: "settings", label: "Pengaturan & cadangan", icon: "settings" },
  ] },
];
const ALL_TABS = NAV.flatMap((g) => g.items);

const BTN_EDIT =
  "px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-600 text-slate-700 hover:text-white text-xs font-semibold transition";
const BTN_DEL =
  "px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-600 text-rose-600 hover:text-white text-xs font-semibold transition";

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
  const [tab, setTab] = useState<Tab>("overview");
  const [period, setPeriod] = useState<Period>("week");
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [crud, setCrud] = useState<{ entity: CrudEntity; id: string | null } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [printId, setPrintId] = useState<string | null>(null);

  const [searchProducts, setSearchProducts] = useState("");
  const [searchSales, setSearchSales] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "DP" | "Lunas" | "Penawaran">("ALL");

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

  // ---- Ringkasan ----
  const now = new Date();
  const stats = periodStats(db.sales, period, now);
  const daily = dailyOmzet(db.sales, 14, now);
  const perCashier = omzetByCashier(db.sales, period, now);
  const dailyMax = Math.max(1, ...daily.map((d) => d.total));
  const totalReceivable = db.sales.reduce((sum, s) => sum + remainingOf(s), 0);
  const dueList = db.sales
    .filter((s) => remainingOf(s) > 0)
    .sort((x, y) => (saleTime(x)?.getTime() ?? 0) - (saleTime(y)?.getTime() ?? 0))
    .slice(0, 4);
  const statusCounts = {
    ALL: db.sales.length,
    DP: db.sales.filter((s) => s.status === "DP").length,
    Lunas: db.sales.filter((s) => s.status === "Lunas").length,
    Penawaran: db.sales.filter((s) => s.status === "Penawaran").length,
  };

  const counts: Partial<Record<Tab, number>> = {
    products: db.products.length,
    colors: db.colors.length,
    glass: db.glass.length,
    addons: db.addons.length,
    sales: db.sales.length,
  };

  function remindWa(s: Sale) {
    const num = waNumber(s.customerPhone);
    if (!num) {
      showToast("Nomor WhatsApp pelanggan belum valid.");
      return;
    }
    const text =
      `Halo ${s.customerName}, kami dari ${db.settings.storeName}.\n` +
      `Mengingatkan tagihan nota ${s.id}: total ${formatRp(s.grandTotal)}, sudah dibayar ${formatRp(s.dpPaid)}, ` +
      `sisa *${formatRp(remainingOf(s))}*.\nTerima kasih.`;
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function openMenu(e: React.MouseEvent<HTMLButtonElement>, id: string) {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(8, Math.min(window.innerWidth - 208, r.right - 200));
    const y = r.bottom + 6 + 230 > window.innerHeight ? Math.max(8, r.top - 236) : r.bottom + 6;
    setMenu({ id, x, y });
  }

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    // Hanya scroll halaman yang menutup menu (scroll tabel ke samping tidak).
    const onScroll = (e: Event) => e.target === document && close();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key);
    };
  }, [menu]);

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

  const menuSale = menu ? db.sales.find((x) => x.id === menu.id) : null;
  const deltaTxt =
    stats.deltaPct === null
      ? `Belum ada pembanding (${stats.compareLabel})`
      : `${stats.deltaPct >= 0 ? "▲" : "▼"} ${Math.abs(stats.deltaPct)}% vs ${stats.compareLabel}`;

  return (
    <div className="flex-1 flex flex-col lg:flex-row u-page">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex w-64 shrink-0 u-side flex-col justify-between p-3 sticky top-16 self-start h-[calc(100vh-4rem)] overflow-y-auto">
        <nav aria-label="Menu Owner">
          {NAV.map((g, gi) => (
            <div key={gi}>
              {g.group ? <div className="u-sidegroup">{g.group}</div> : <div className="pt-2" />}
              {g.items.map((t) => (
                <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-current={tab === t.key ? "page" : undefined} className={`u-sideitem ${tab === t.key ? "on" : ""}`}>
                  <Icon name={t.icon} size={18} />
                  <span>{t.label}</span>
                  {counts[t.key] !== undefined && <span className="u-count">{counts[t.key]}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <button type="button" onClick={logoutOwner} className="u-sideitem" style={{ color: "var(--bad)" }}>
          <Icon name="logout" size={18} /> Keluar dari Owner
        </button>
      </aside>

      <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 space-y-5 max-w-[1400px]">
        {/* Navigasi mobile */}
        <div className="lg:hidden -mx-3 px-3 overflow-x-auto">
          <div className="flex gap-2 w-max pb-1" role="tablist" aria-label="Menu Owner">
            {ALL_TABS.map((t) => (
              <button key={t.key} type="button" onClick={() => setTab(t.key)} className={`u-chip ${tab === t.key ? "on" : ""}`}>
                <Icon name={t.icon} size={14} /> {t.label.replace(" & cadangan", "")}
              </button>
            ))}
            <button type="button" onClick={logoutOwner} className="u-chip" style={{ color: "var(--bad)" }}>Keluar</button>
          </div>
        </div>

        {/* RINGKASAN */}
        {tab === "overview" && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Ringkasan</h1>
                <p className="text-sm u-muted mt-0.5">Performa penjualan toko Anda.</p>
              </div>
              <div className="u-seg" role="group" aria-label="Periode">
                {([["today", "Hari ini"], ["week", "7 hari"], ["month", "Bulan ini"]] as [Period, string][]).map(([k, l]) => (
                  <button key={k} type="button" className={period === k ? "on" : ""} aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
              <div className="u-card u-kpi">
                <div className="flex items-center justify-between"><span className="text-xs font-bold u-muted">Omzet</span><span className="ico ok"><Icon name="trend" size={16} /></span></div>
                <div className="text-lg sm:text-2xl font-extrabold u-mono truncate" data-testid="kpi-omzet">{formatRp(stats.omzet)}</div>
                <span className="text-[11.5px] font-semibold" style={{ color: stats.deltaPct === null ? "var(--muted)" : stats.deltaPct >= 0 ? "var(--ok)" : "var(--bad)" }}>{deltaTxt}</span>
              </div>
              <div className="u-card u-kpi">
                <div className="flex items-center justify-between"><span className="text-xs font-bold u-muted">Pesanan deal</span><span className="ico pri"><Icon name="receipt" size={16} /></span></div>
                <div className="text-lg sm:text-2xl font-extrabold u-mono">{stats.dealCount}</div>
                <span className="text-[11.5px] u-muted">{stats.lunasCount} lunas · {stats.dpCount} DP</span>
              </div>
              <div className="u-card u-kpi">
                <div className="flex items-center justify-between"><span className="text-xs font-bold u-muted">Piutang DP</span><span className="ico warn"><Icon name="bell" size={16} /></span></div>
                <div className="text-lg sm:text-2xl font-extrabold u-mono truncate" data-testid="kpi-piutang">{formatRp(totalReceivable)}</div>
                <span className="text-[11.5px] u-muted">Seluruh tagihan belum lunas</span>
              </div>
              <div className="u-card u-kpi">
                <div className="flex items-center justify-between"><span className="text-xs font-bold u-muted">Konversi</span><span className="ico pri"><Icon name="check" size={16} /></span></div>
                <div className="text-lg sm:text-2xl font-extrabold u-mono">{stats.conversionPct === null ? "—" : `${stats.conversionPct}%`}</div>
                <span className="text-[11.5px] u-muted">{stats.dealCount} deal dari {stats.dealCount + stats.offerCount} transaksi</span>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-4">
              <section className="u-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="u-h2">Omzet 14 hari terakhir</h2>
                  <span className="text-[11.5px] u-muted">DP &amp; Lunas</span>
                </div>
                <div className="u-bars" role="img" aria-label={`Grafik omzet 14 hari terakhir, tertinggi ${formatRp(dailyMax)}`}>
                  {daily.map((d, i) => (
                    <div key={i} className={`u-bar1 ${i === daily.length - 1 ? "last" : ""}`} title={`${d.date.getDate()}/${d.date.getMonth() + 1}: ${formatRp(d.total)}`}>
                      <i style={{ height: `${Math.max(2, Math.round((d.total / dailyMax) * 100))}%`, opacity: d.total === 0 ? 0.35 : 1 }} />
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-[11px] u-muted">
                  <span>{daily[0].date.getDate()}/{daily[0].date.getMonth() + 1}</span>
                  <span>Hari ini</span>
                </div>
              </section>

              {perCashier.length > 0 && (
                <section className="u-card p-4 sm:p-5 space-y-3 xl:col-span-2" aria-label="Omzet per kasir">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="u-h2">Omzet per kasir</h2>
                    <span className="text-[11.5px] u-muted">Periode terpilih</span>
                  </div>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                    {perCashier.map((c) => (
                      <li key={c.name} className="p-3 rounded-xl" style={{ background: "var(--card2)", border: "1px solid var(--line)" }}>
                        <div className="font-bold text-[13.5px] truncate">{c.name}</div>
                        <div className="font-extrabold text-[15px] u-mono">{formatRp(c.omzet)}</div>
                        <div className="text-[11.5px] u-muted">{c.count} transaksi</div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="u-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="u-h2">Perlu ditagih</h2>
                  <button type="button" className="text-xs font-bold" style={{ color: "var(--pri-text)", background: "transparent", border: 0, cursor: "pointer" }} onClick={() => { setStatusFilter("DP"); setTab("sales"); }}>Lihat semua</button>
                </div>
                {dueList.length === 0 ? (
                  <div className="u-note ok"><Icon name="check" size={16} /> Tidak ada tagihan tertunda.</div>
                ) : (
                  <ul className="space-y-2">
                    {dueList.map((s) => {
                      const d = daysAgo(saleTime(s), now);
                      return (
                        <li key={s.id} className="flex items-center gap-3 p-2.5 rounded-xl" style={{ background: "var(--card2)", border: "1px solid var(--line)" }}>
                          <button type="button" className="min-w-0 flex-1 text-left" style={{ background: "transparent", border: 0, cursor: "pointer", color: "inherit" }} onClick={() => setDetailId(s.id)}>
                            <div className="font-bold text-[13px] truncate">{s.customerName}</div>
                            <div className="text-[11.5px] u-muted">{s.id}{d !== null ? ` · ${d === 0 ? "hari ini" : `${d} hari lalu`}` : ""}</div>
                          </button>
                          <div className="text-right shrink-0">
                            <div className="font-extrabold text-[13px] u-mono" style={{ color: "var(--warn)" }}>{formatRp(remainingOf(s))}</div>
                            <button type="button" className="u-btn sm wa" style={{ height: 28, marginTop: 4, padding: "0 10px" }} onClick={() => remindWa(s)}>
                              <Icon name="chat" size={13} /> Ingatkan
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}

        {tab === "staff" && <StaffPanel />}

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
          <section className="u-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">Penjualan</h2>
                <p className="text-xs u-muted">Transaksi dari layar Kasir otomatis masuk ke sini.</p>
              </div>
              <button type="button" onClick={exportCsv} className="u-btn sm"><Icon name="download" size={15} /> Unduh CSV</button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(["ALL", "DP", "Lunas", "Penawaran"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={statusFilter === k} onClick={() => setStatusFilter(k)} className={`u-chip ${statusFilter === k ? "on" : ""}`}>
                  {k === "ALL" ? "Semua" : k} <span style={{ opacity: 0.7 }}>{statusCounts[k]}</span>
                </button>
              ))}
              <div className="u-field sm flex-1 min-w-[200px] sm:max-w-xs sm:ml-auto">
                <Icon name="search" size={15} />
                <input type="search" value={searchSales} onChange={(e) => setSearchSales(e.target.value)} placeholder="Cari No. Nota atau pelanggan…" aria-label="Cari transaksi" />
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl" style={{ border: "1px solid var(--line)" }}>
              <table className="u-table">
                <thead>
                  <tr><th>No. Nota</th><th>Pelanggan</th><th>Kasir</th><th>Status</th><th className="r">Total</th><th className="r">Sisa tagihan</th><th aria-label="Aksi" /></tr>
                </thead>
                <tbody>
                  {filteredSales.length === 0 ? (
                    <tr><td colSpan={7} className="text-center u-muted" style={{ padding: 40 }}>Belum ada data transaksi yang cocok.</td></tr>
                  ) : (
                    filteredSales.map((s) => {
                      const remaining = remainingOf(s);
                      return (
                        <tr key={s.id} className={`row ${detailId === s.id ? "sel" : ""}`} onClick={() => setDetailId(s.id)}>
                          <td>
                            <div className="font-bold u-mono" style={{ color: "var(--pri-text)" }}>{s.id}</div>
                            <div className="text-[11px] u-muted">{s.date}</div>
                          </td>
                          <td>
                            <div className="font-semibold">{s.customerName}</div>
                            <div className="text-[11px] u-muted">{s.customerPhone} · {s.items.length} item</div>
                          </td>
                          <td className="text-[12.5px]">
                            {s.cashierName ? <><div className="font-semibold">{s.cashierName}</div>{s.deviceName && <div className="text-[11px] u-muted">{s.deviceName}</div>}</> : <span className="u-muted">—</span>}
                          </td>
                          <td><span className={`u-pill ${s.status === "Lunas" ? "ok" : s.status === "DP" ? "warn" : "gray"}`}>{s.status}</span></td>
                          <td className="r font-bold u-mono whitespace-nowrap">{formatRp(s.grandTotal)}</td>
                          <td className="r font-semibold u-mono whitespace-nowrap" style={{ color: remaining > 0 ? "var(--warn)" : "var(--muted)" }}>{remaining > 0 ? formatRp(remaining) : "—"}</td>
                          <td className="r">
                            <button type="button" className="u-iconbtn" style={{ width: 32, height: 32 }} aria-label={`Aksi untuk ${s.id}`} aria-haspopup="menu" onClick={(e) => openMenu(e, s.id)}>
                              <Icon name="more" size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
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
        <SaleDrawer
          sale={detailSale}
          now={now}
          onClose={() => setDetailId(null)}
          onPrint={() => { setDetailId(null); setPrintId(detailSale.id); }}
          onPaid={() => { setDetailId(null); markSaleAsPaid(detailSale.id); }}
          onRemind={() => remindWa(detailSale)}
          onDelete={() => { setDetailId(null); deleteSale(detailSale.id); }}
        />
      )}

      {menu && menuSale && (
        <>
          <div className="fixed inset-0 z-[69]" onClick={() => setMenu(null)} aria-hidden="true" />
          <div className="u-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
            <button type="button" role="menuitem" onClick={() => { setMenu(null); setDetailId(menuSale.id); }}><Icon name="list" size={16} /> Detail</button>
            <button type="button" role="menuitem" onClick={() => { setMenu(null); setPrintId(menuSale.id); }}><Icon name="print" size={16} /> Cetak nota</button>
            {menuSale.status !== "Lunas" && (
              <button type="button" role="menuitem" onClick={() => { setMenu(null); markSaleAsPaid(menuSale.id); }}><Icon name="check" size={16} /> Lunaskan</button>
            )}
            {remainingOf(menuSale) > 0 && (
              <button type="button" role="menuitem" onClick={() => { setMenu(null); remindWa(menuSale); }}><Icon name="chat" size={16} /> Ingatkan via WA</button>
            )}
            <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(null); deleteSale(menuSale.id); }}><Icon name="x" size={16} /> Hapus</button>
          </div>
        </>
      )}

      {printSale && <NotaModal sale={printSale} onClose={() => setPrintId(null)} />}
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

function SaleDrawer({ sale: s, now, onClose, onPrint, onPaid, onRemind, onDelete }: { sale: Sale; now: Date; onClose: () => void; onPrint: () => void; onPaid: () => void; onRemind: () => void; onDelete: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const remaining = remainingOf(s);
  const paid = s.status === "Lunas" ? s.grandTotal : s.dpPaid;
  const pct = s.grandTotal > 0 ? Math.min(100, Math.round((paid / s.grandTotal) * 100)) : 0;
  const d = daysAgo(saleTime(s), now);
  return (
    <>
      <div className="u-overlay" onClick={onClose} aria-hidden="true" />
      <aside className="u-drawer" role="dialog" aria-modal="true" aria-label={`Detail nota ${s.id}`}>
        <div className="flex items-start justify-between gap-3 p-5" style={{ borderBottom: "1px solid var(--line)" }}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-extrabold u-mono">{s.id}</h3>
              <span className={`u-pill ${s.status === "Lunas" ? "ok" : s.status === "DP" ? "warn" : "gray"}`}>{s.status}</span>
            </div>
            <p className="text-xs u-muted mt-1">{s.date}{d !== null && d > 0 ? ` · ${d} hari lalu` : ""}</p>
          </div>
          <button type="button" className="u-iconbtn" onClick={onClose} aria-label="Tutup"><Icon name="x" size={17} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-bold"><span>Pembayaran</span><span className="u-mono">{pct}%</span></div>
            <div className="u-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="u-note ok justify-between"><span>Dibayar</span><b className="u-mono">{formatRp(paid)}</b></div>
              <div className={`u-note ${remaining > 0 ? "warn" : "info"} justify-between`}><span>Sisa</span><b className="u-mono">{formatRp(remaining)}</b></div>
            </div>
          </div>

          <div>
            <span className="u-lbl">Pelanggan</span>
            <div className="font-bold text-sm">{s.customerName}</div>
            <div className="text-xs u-muted">{s.customerPhone}</div>
          </div>
          {s.cashierName && (
            <div>
              <span className="u-lbl">Dibuat oleh</span>
              <div className="font-bold text-sm">{s.cashierName}</div>
              {s.deviceName && <div className="text-xs u-muted">Perangkat: {s.deviceName}</div>}
            </div>
          )}

          <div className="space-y-2">
            <span className="u-lbl">Item ({s.items.length})</span>
            {s.items.map((it, idx) => (
              <div key={idx} className="p-3 rounded-xl space-y-1 text-xs" style={{ background: "var(--card2)", border: "1px solid var(--line)" }}>
                <div className="font-bold text-[13px]">{idx + 1}. {it.productName} <span className="u-muted font-medium">({it.qty} unit)</span></div>
                <div className="u-muted">{it.widthCm}×{it.heightCm} cm ({Number(it.billedArea).toFixed(2)} m²) · {it.colorName} · {it.glassName}</div>
                {it.addonsSummary !== "-" && <div className="u-muted">Tambahan: {it.addonsSummary}</div>}
                <div className="text-right font-extrabold text-[13px] u-mono">{formatRp(it.subtotal)}</div>
              </div>
            ))}
            <div className="flex justify-between items-center pt-1">
              <span className="text-sm font-bold">Total tagihan</span>
              <span className="text-lg font-extrabold u-mono" style={{ color: "var(--pri-text)" }}>{formatRp(s.grandTotal)}</span>
            </div>
          </div>
        </div>

        <div className="p-4 grid grid-cols-2 gap-2.5" style={{ borderTop: "1px solid var(--line)" }}>
          {s.status !== "Lunas" && (
            <button type="button" className="u-btn ok col-span-2" onClick={onPaid}><Icon name="check" size={16} /> Tandai lunas</button>
          )}
          <button type="button" className="u-btn" onClick={onPrint}><Icon name="print" size={16} /> Cetak nota</button>
          {remaining > 0 ? (
            <button type="button" className="u-btn wa" onClick={onRemind}><Icon name="chat" size={16} /> Ingatkan WA</button>
          ) : (
            <button type="button" className="u-btn danger" onClick={onDelete}><Icon name="x" size={16} /> Hapus</button>
          )}
          {remaining > 0 && (
            <button type="button" className="u-btn danger col-span-2" onClick={onDelete}><Icon name="x" size={16} /> Hapus transaksi</button>
          )}
        </div>
      </aside>
    </>
  );
}
