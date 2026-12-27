"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { calculate } from "@/lib/calc";
import { copyText, formatDateTime, formatRp } from "@/lib/format";
import type { CartItem, Sale, SaleStatus } from "@/lib/types";
import NotaModal from "./NotaModal";
import Icon from "./Icon";
import ProductArt from "./ProductArt";
import { getLastCashier, setLastCashier } from "@/lib/device";

type Filter = "Semua" | "Pintu" | "Jendela" | "Swing" | "Sliding" | "Fixed";
const FILTERS: Filter[] = ["Semua", "Pintu", "Jendela", "Swing", "Sliding", "Fixed"];
const PRESETS: [number, number][] = [[90, 210], [80, 200], [100, 210], [120, 120], [150, 110]];
const matchFilter = (p: { category: string; type: string }, f: Filter) =>
  f === "Semua" || p.category === f || p.type === f;

const MAX_DIM_CM = 3000;

/** Ambil digit nomor telepon (abaikan spasi, tanda hubung, +, dll). */
function phoneDigits(v: string): string {
  return v.replace(/\D/g, "");
}

export default function KasirView() {
  const { db, createSale, showToast, requestSwitchMode, isRemote, cashiers } = useStore();

  const [filter, setFilter] = useState<Filter>("Semua");
  const [productId, setProductId] = useState(db.products[0]?.id ?? "");
  const [colorId, setColorId] = useState(db.colors[0]?.id ?? "");
  const [glassId, setGlassId] = useState(db.glass[0]?.id ?? "");
  const [addonQtys, setAddonQtys] = useState<Record<string, number>>({});
  const [width, setWidth] = useState("90");
  const [height, setHeight] = useState("210");
  const [qtyStr, setQtyStr] = useState("1");
  const [cart, setCart] = useState<CartItem[]>([]);

  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [payStatus, setPayStatus] = useState<SaleStatus>("DP");
  const [dpAmount, setDpAmount] = useState("");
  const [printSale, setPrintSale] = useState<Sale | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [cashierId, setCashierId] = useState("");
  const [pin, setPin] = useState("");
  const [tab, setTab] = useState<"kasir" | "keranjang">("kasir");

  // Pilihan yang sudah dihapus owner otomatis jatuh ke item pertama
  const product = db.products.find((p) => p.id === productId) ?? db.products[0];
  const color = db.colors.find((c) => c.id === colorId) ?? db.colors[0];
  const glass = db.glass.find((g) => g.id === glassId) ?? db.glass[0];

  const minArea = Number(db.settings.minAreaSqm) || 1.0;
  const qty = Math.max(1, parseInt(qtyStr, 10) || 1);
  const wCm = parseFloat(width) || 0;
  const hCm = parseFloat(height) || 0;

  const calc = useMemo(
    () =>
      calculate({
        wCm,
        hCm,
        qty,
        minArea,
        product,
        color,
        glass,
        addons: db.addons,
        addonQtys,
      }),
    [wCm, hCm, qty, minArea, product, color, glass, db.addons, addonQtys]
  );

  const needle = search.trim().toLowerCase();
  const visibleProducts = db.products.filter(
    (p) => matchFilter(p, filter) && (!needle || `${p.name} ${p.category} ${p.type} ${p.desc}`.toLowerCase().includes(needle))
  );

  // Kasir terpilih: pilihan terakhir bila masih aktif; bila hanya ada satu kasir, langsung dipakai
  const activeCashierId =
    cashiers.find((c) => c.id === cashierId)?.id ??
    cashiers.find((c) => c.id === getLastCashier())?.id ??
    (cashiers.length === 1 ? cashiers[0].id : "");

  const phoneRequired = payStatus !== "Lunas";
  const sizeInvalid = wCm <= 0 || hCm <= 0 || wCm > MAX_DIM_CM || hCm > MAX_DIM_CM;

  const cartTotal = cart.reduce((s, i) => s + i.subtotal, 0);
  const cartUnits = cart.reduce((s, i) => s + i.qty, 0);

  function adjustQty(delta: number) {
    setQtyStr(String(Math.max(1, Math.min(999, qty + delta))));
  }

  function changeCartQty(id: string, delta: number) {
    // subtotal harus selalu = harga satuan × jumlah (divalidasi juga di server)
    setCart((c) =>
      c.map((i) => {
        if (i.id !== id) return i;
        const n = Math.max(1, Math.min(999, i.qty + delta));
        return { ...i, qty: n, subtotal: i.unitPrice * n };
      })
    );
  }

  function toggleAddon(id: string) {
    setAddonQtys((q) => ({ ...q, [id]: (q[id] || 0) > 0 ? 0 : 1 }));
  }

  function changeAddonQty(id: string, delta: number) {
    setAddonQtys((q) => ({
      ...q,
      [id]: Math.max(0, Math.min(99, (q[id] || 0) + delta)),
    }));
  }

  function addToCart() {
    if (!calc.product || calc.wCm <= 0 || calc.hCm <= 0) {
      showToast("Masukkan lebar dan tinggi yang valid (lebih dari 0).");
      return;
    }
    if (calc.wCm > MAX_DIM_CM || calc.hCm > MAX_DIM_CM) {
      showToast(`Ukuran maksimum ${MAX_DIM_CM} cm per sisi.`);
      return;
    }
    const addonsSummary =
      calc.chosenAddons.length > 0
        ? calc.chosenAddons.map((a) => `${a.name} (${a.qty} ${a.unit})`).join(", ")
        : "-";

    setCart((c) => [
      ...c,
      {
        id: "cart-" + Date.now() + Math.random().toString(36).slice(2, 5),
        productName: calc.product!.name,
        widthCm: calc.wCm,
        heightCm: calc.hCm,
        billedArea: calc.billedArea,
        colorName: calc.color?.name || "-",
        glassName: calc.glass?.name || "-",
        addonsSummary,
        qty: calc.qty,
        unitPrice: calc.unitPrice,
        subtotal: calc.subtotal,
      },
    ]);
    showToast(`${calc.qty} Unit ${calc.product.name} masuk ke keranjang.`);
  }

  async function copyWaQuotation() {
    if (cart.length === 0) return;
    const name = custName.trim() || "Pelanggan";
    const lines = cart
      .map(
        (item, idx) =>
          `${idx + 1}. *${item.productName}* (${item.qty} Unit)\n` +
          `   • Ukuran: ${item.widthCm}×${item.heightCm} cm (${item.billedArea.toFixed(2)} m²)\n` +
          `   • Warna: ${item.colorName} | Kaca: ${item.glassName}\n` +
          `   • Tambahan: ${item.addonsSummary}\n` +
          `   • Subtotal: *${formatRp(item.subtotal)}*`
      )
      .join("\n\n");

    const text =
      `*PENAWARAN HARGA CUSTOM uPVC*\n` +
      `*${db.settings.storeName}*\n` +
      `Kepada Yth: *${name}*\n` +
      `----------------------------------------\n` +
      `${lines}\n` +
      `----------------------------------------\n` +
      `*TOTAL ESTIMASI: ${formatRp(cartTotal)}*\n` +
      `_(Harga sudah termasuk paket daun, kusen & aksesoris standar)_`;

    const ok = await copyText(text);
    showToast(
      ok
        ? "Rincian penawaran WA berhasil disalin ke clipboard!"
        : "Gagal menyalin otomatis. Izinkan akses clipboard atau salin manual dari Cetak Penawaran."
    );
  }

  function buildSale(id: string, name: string): Sale {
    let dpPaid = 0;
    if (payStatus === "Lunas") dpPaid = cartTotal;
    else if (payStatus === "DP")
      dpPaid = Math.min(cartTotal, Math.max(0, parseFloat(dpAmount) || 0));

    const now = new Date();

    return {
      id,
      date: formatDateTime(now),
      createdAt: now.toISOString(),
      customerName: name,
      customerPhone: custPhone.trim() || "-",
      status: payStatus,
      grandTotal: cartTotal,
      dpPaid,
      items: cart.map(({ id: _id, ...rest }) => rest),
    };
  }

  // Cetak pratinjau tanpa menyimpan transaksi
  function previewNota() {
    if (cart.length === 0) return;
    setPrintSale(buildSale("DRAFT", custName.trim()));
  }

  async function saveTransaction() {
    if (cart.length === 0 || saving) return;
    const name = custName.trim();
    if (!name) {
      showToast("Harap isi Nama Pelanggan terlebih dahulu.");
      return;
    }

    const digits = phoneDigits(custPhone);
    if (phoneRequired && digits.length === 0) {
      showToast("No. WhatsApp wajib diisi untuk transaksi DP / Penawaran.");
      return;
    }
    if (digits.length > 0 && (digits.length < 9 || digits.length > 15)) {
      showToast("No. WhatsApp tidak valid (9–15 digit).");
      return;
    }

    if (payStatus === "DP") {
      const dp = parseFloat(dpAmount) || 0;
      if (dp <= 0) {
        showToast("Isi nominal DP lebih dari 0, atau pilih 'Penawaran' jika belum ada pembayaran.");
        return;
      }
      if (dp >= cartTotal) {
        showToast("Nominal DP sudah mencapai total. Pilih 'Lunas 100%'.");
        return;
      }
    }

    if (isRemote) {
      if (!activeCashierId) {
        showToast(cashiers.length === 0 ? "Belum ada kasir. Minta Owner menambahkan kasir." : "Pilih nama kasir terlebih dahulu.");
        return;
      }
      if (!/^\d{4,6}$/.test(pin)) {
        showToast("Masukkan PIN kasir (4–6 digit angka).");
        return;
      }
    }

    // Nomor nota diberikan oleh penyimpanan (server/lokal) agar tidak bentrok
    setSaving(true);
    const sale = await createSale(buildSale("", name), isRemote ? { cashierId: activeCashierId, pin } : undefined);
    setSaving(false);
    setPin(""); // PIN tidak pernah disimpan; wajib diketik lagi di setiap transaksi
    if (!sale) return; // pesan galat sudah ditampilkan; keranjang & isian tetap utuh
    if (isRemote) setLastCashier(activeCashierId);

    setCart([]);
    setCustName("");
    setCustPhone("");
    setDpAmount("");
    setPayStatus("DP");
    setTab("kasir");
    setPrintSale(sale); // langsung tampilkan nota untuk dicetak
    showToast(`Transaksi ${sale.id} (${sale.status}) tersimpan ke Panel Owner!`);
  }

  const diagMax = 120;
  const ratio = wCm > 0 && hCm > 0 ? wCm / hCm : 0.43;
  const dW = ratio >= 1 ? diagMax : Math.max(28, Math.round(diagMax * ratio));
  const dH = ratio >= 1 ? Math.max(28, Math.round(diagMax / ratio)) : diagMax;
  const dpNum = Math.max(0, parseFloat(dpAmount) || 0);
  const dpRemain = Math.max(0, cartTotal - dpNum);

  return (
    <div className="flex-1 u-page py-4 sm:py-6 px-3 sm:px-6 pb-44 lg:pb-8">
      <div className="max-w-[1480px] mx-auto space-y-4">
        <div className={`flex flex-wrap items-end justify-between gap-3 pt-1 ${tab === "keranjang" ? "hidden lg:flex" : ""}`}>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight" style={{ color: "var(--text)" }}>
              Kalkulator Harga Custom
            </h1>
            <p className="text-sm u-muted mt-0.5">
              Masukkan ukuran dalam cm, harga terhitung otomatis dan siap dicetak.
            </p>
          </div>
          <span className="u-pill pri nodot">Luas minimum {minArea.toFixed(2)} m² / set</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* KIRI */}
          <div className={`lg:col-span-7 xl:col-span-8 space-y-4 ${tab === "keranjang" ? "hidden lg:block lg:space-y-4" : ""}`}>
            {/* 1 Produk */}
            <section className="u-card p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="u-h2 flex items-center gap-2.5"><span className="u-step">1</span>Pilih paket produk</h2>
                  <p className="text-[11.5px] u-muted mt-1">Paket set sudah termasuk daun, kusen uPVC, serta engsel &amp; kunci standar.</p>
                </div>
                <div className="u-field sm w-full sm:w-56">
                  <Icon name="search" size={15} />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari produk…"
                    aria-label="Cari produk"
                  />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter produk">
                {FILTERS.map((f) => {
                  const n = db.products.filter((p) => matchFilter(p, f)).length;
                  if (f !== "Semua" && n === 0) return null;
                  return (
                    <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`u-chip ${filter === f ? "on" : ""}`}>
                      {f} <span style={{ opacity: 0.7 }}>{n}</span>
                    </button>
                  );
                })}
              </div>

              {visibleProducts.length === 0 && (
                <div className="text-xs u-muted text-center py-4">Tidak ada produk yang cocok.</div>
              )}
              <div className="flex gap-2.5 overflow-x-auto sm:overflow-visible sm:grid sm:grid-cols-3 xl:grid-cols-4 pb-1">
                {visibleProducts.map((p) => {
                  const active = p.id === product?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProductId(p.id)}
                      aria-pressed={active}
                      className={`u-prod shrink-0 w-[160px] sm:w-auto ${active ? "on" : ""}`}
                    >
                      {active && (
                        <span className="u-check"><Icon name="check" size={12} /></span>
                      )}
                      <div className="art"><ProductArt product={p} /></div>
                      <div>
                        <div className="u-tag">{p.category} • {p.type} • {p.leaves > 0 ? `${p.leaves} daun` : "kusen mati"}</div>
                        <div className="font-extrabold text-[13px] leading-snug mt-0.5">{p.name}</div>
                      </div>
                      <div className="mt-auto">
                        <span className="font-extrabold text-[13px]" style={{ color: "var(--pri-text)" }}>{formatRp(p.pricePerSqm)}</span>
                        <span className="text-[11px] u-muted">/m²</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2 Ukuran */}
            <section className="u-card p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="u-h2 flex items-center gap-2.5"><span className="u-step">2</span>Ukuran &amp; jumlah</h2>
                <span className="u-pill pri nodot">Input dalam cm</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                <DimInput id="k-width" label="Lebar" value={width} onChange={setWidth} invalid={wCm <= 0 || wCm > MAX_DIM_CM} />
                <DimInput id="k-height" label="Tinggi" value={height} onChange={setHeight} invalid={hCm <= 0 || hCm > MAX_DIM_CM} />
                <div>
                  <label htmlFor="k-qty" className="u-lbl">Jumlah</label>
                  <div className="u-stepper lg w-full sm:w-auto">
                    <button type="button" onClick={() => adjustQty(-1)} aria-label="Kurangi jumlah"><Icon name="minus" size={16} /></button>
                    <input id="k-qty" type="number" min={1} max={999} value={qtyStr} onChange={(e) => setQtyStr(e.target.value)} />
                    <button type="button" className="p" onClick={() => adjustQty(1)} aria-label="Tambah jumlah"><Icon name="plus" size={16} /></button>
                  </div>
                </div>
              </div>

              <div>
                <span className="u-lbl">Ukuran umum</span>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map(([w, h]) => {
                    const on = wCm === w && hCm === h;
                    return (
                      <button key={`${w}x${h}`} type="button" className={`u-chip ${on ? "on" : ""}`} onClick={() => { setWidth(String(w)); setHeight(String(h)); }}>
                        {w}×{h}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center">
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="u-note info justify-between">
                      <span>Luas aktual</span>
                      <b className="u-mono" style={{ color: "var(--text)" }}>{calc.actualArea.toFixed(2)} m²</b>
                    </div>
                    <div className="u-note ok justify-between">
                      <span>Luas ditagih</span>
                      <b className="u-mono">{calc.billedArea.toFixed(2)} m²</b>
                    </div>
                  </div>
                  {sizeInvalid && (
                    <div role="alert" className="u-note bad">
                      <Icon name="alert" size={16} />
                      Lebar dan tinggi harus lebih dari 0 dan maksimal {MAX_DIM_CM} cm.
                    </div>
                  )}
                  {calc.isMinApplied && (
                    <div className="u-note warn">
                      <Icon name="alert" size={16} />
                      <span>Luas aktual ({calc.actualArea.toFixed(2)} m²) di bawah batas minimum toko. Otomatis dihitung {minArea.toFixed(2)} m².</span>
                    </div>
                  )}
                </div>
                <div className="hidden sm:flex flex-col items-center gap-1.5 px-4" aria-hidden="true">
                  <div style={{ width: dW, height: dH, border: "2.5px solid var(--pri)", borderRadius: 4, background: "var(--pri-soft)", position: "relative" }}>
                    <span style={{ position: "absolute", left: "50%", bottom: "100%", transform: "translateX(-50%)", fontSize: 10.5, fontWeight: 700, color: "var(--muted)", whiteSpace: "nowrap", marginBottom: 3 }}>{wCm || 0} cm</span>
                  </div>
                  <span className="text-[10.5px] font-bold u-muted">tinggi {hCm || 0} cm</span>
                </div>
              </div>
            </section>

            {/* 3 + 4 Warna & kaca */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <section className="u-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="u-h2 flex items-center gap-2.5"><span className="u-step">3</span>Warna profil</h2>
                  <span className="text-[11px] u-muted font-medium">Tambahan / m²</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {db.colors.map((c) => {
                    const active = c.id === color?.id;
                    return (
                      <button key={c.id} type="button" onClick={() => setColorId(c.id)} aria-pressed={active} className={`u-swbtn ${active ? "on" : ""}`} style={{ flex: "0 0 auto", minWidth: 74 }}>
                        <span className="u-sw" style={{ background: c.hex }} />
                        <span className="text-[11.5px] font-bold text-center leading-tight">{c.name}</span>
                        <span className="text-[10.5px] u-muted font-semibold">{c.extraPerSqm === 0 ? "+Rp 0" : `+${formatRp(c.extraPerSqm)}`}</span>
                      </button>
                    );
                  })}
                </div>
                {color && (
                  <div className="u-note info">
                    <span className="u-sw" style={{ background: color.hex, width: 18, height: 18 }} />
                    Terpilih: <b style={{ color: "var(--text)" }}>{color.name}</b>
                    <span className="ml-auto u-mono">{color.extraPerSqm === 0 ? "+Rp 0/m²" : `+${formatRp(color.extraPerSqm)}/m²`}</span>
                  </div>
                )}
              </section>

              <section className="u-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="u-h2 flex items-center gap-2.5"><span className="u-step">4</span>Variasi kaca</h2>
                  <span className="u-pill ok nodot">× {calc.billedArea.toFixed(2)} m²</span>
                </div>
                <div className="flex flex-col gap-2">
                  {db.glass.map((g) => {
                    const active = g.id === glass?.id;
                    return (
                      <button key={g.id} type="button" onClick={() => setGlassId(g.id)} aria-pressed={active} className={`u-chip ${active ? "on" : ""} justify-between`} style={{ borderRadius: 12, padding: "10px 12px" }}>
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="u-radio">{active && <i />}</span>
                          <span className="truncate">{g.name}</span>
                        </span>
                        <span className="u-mono font-bold">+{formatRp(g.pricePerSqm)}/m²</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* 5 Aksesoris */}
            <section className="u-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="u-h2 flex items-center gap-2.5"><span className="u-step">5</span>Aksesoris &amp; jasa tambahan</h2>
                <span className="text-[11px] u-muted font-medium">Per unit/set</span>
              </div>
              {db.addons.length === 0 && <p className="text-xs u-muted">Tidak ada aksesoris tambahan.</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {db.addons.map((a) => {
                  const n = addonQtys[a.id] || 0;
                  const checked = n > 0;
                  return (
                    <div key={a.id} className={`u-addon ${checked ? "on" : ""}`}>
                      <button type="button" role="checkbox" aria-checked={checked} onClick={() => toggleAddon(a.id)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left" style={{ background: "transparent", border: 0, cursor: "pointer", color: "inherit" }}>
                        <span className="u-radio" style={{ borderRadius: 5, background: checked ? "var(--pri)" : "transparent", borderColor: checked ? "var(--pri)" : "var(--line)", color: "#fff", width: 18, height: 18 }}>
                          {checked && <Icon name="check" size={12} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-bold truncate">{a.name}</span>
                          <span className="block text-[11.5px] u-muted">{formatRp(a.price)} / {a.unit}</span>
                        </span>
                      </button>
                      <div className="u-stepper sm">
                        <button type="button" onClick={() => changeAddonQty(a.id, -1)} aria-label={`Kurangi ${a.name}`}><Icon name="minus" size={13} /></button>
                        <span className="n">{n}</span>
                        <button type="button" className="p" onClick={() => changeAddonQty(a.id, 1)} aria-label={`Tambah ${a.name}`}><Icon name="plus" size={13} /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* KANAN */}
          <div className={`lg:col-span-5 xl:col-span-4 space-y-4 lg:sticky lg:top-20 ${tab === "kasir" ? "hidden lg:block" : ""}`}>
            <section className="u-hero hidden lg:block space-y-3.5" aria-label="Estimasi item saat ini">
              <div className="flex items-start justify-between gap-2" style={{ borderBottom: "1px solid rgba(255,255,255,.18)", paddingBottom: 12 }}>
                <div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider" style={{ color: "#a7f3d0" }}>Estimasi item saat ini</span>
                  <h3 className="font-bold text-sm mt-0.5">{product?.name || "-"} ({wCm}×{hCm} cm)</h3>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0" style={{ background: "rgba(255,255,255,.16)" }}>{qty} Unit</span>
              </div>
              <div className="space-y-1.5 text-xs" style={{ color: "rgba(255,255,255,.78)" }}>
                <Line label={`Profil set (${calc.billedArea.toFixed(2)} m² × ${formatRp(product?.pricePerSqm || 0)})`} value={calc.baseCost} />
                <Line label={`Warna (${color?.name || "-"})`} value={calc.colorCost} />
                <Line label={`Kaca (${glass?.name || "-"})`} value={calc.glassCost} />
                <Line label={`Aksesoris & jasa (${calc.chosenAddons.length} jenis)`} value={calc.addonCost} />
              </div>
              <div className="pt-3 space-y-1" style={{ borderTop: "1px solid rgba(255,255,255,.18)" }}>
                <div className="flex justify-between text-xs" style={{ color: "rgba(255,255,255,.78)" }}>
                  <span>Harga satuan (1 set):</span>
                  <span className="font-bold text-white">{formatRp(calc.unitPrice)}</span>
                </div>
                <div className="flex justify-between items-end gap-2">
                  <span className="text-xs font-semibold" style={{ color: "#a7f3d0" }}>Subtotal item ({qty} Unit):</span>
                  <span className="price" style={{ fontSize: 28 }}>{formatRp(calc.subtotal)}</span>
                </div>
              </div>
              <button type="button" onClick={addToCart} className="u-btn light w-full" style={{ height: 46 }}>
                <Icon name="plus" size={17} />
                <span>Tambah ke Keranjang Pesanan</span>
              </button>
            </section>

            <section className="u-card p-4 sm:p-5 space-y-4" aria-label="Keranjang pesanan">
              <div className="flex items-center justify-between gap-2">
                <h2 className="u-h2 flex items-center gap-2"><Icon name="cart" size={17} />Keranjang pesanan</h2>
                <span className="u-pill pri nodot">{cart.length} Item</span>
              </div>

              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-0.5">
                {cart.length === 0 ? (
                  <div className="text-center py-6 px-3 rounded-xl" style={{ background: "var(--card2)", border: "1px dashed var(--line)" }}>
                    <p className="text-xs font-bold u-muted">Keranjang pesanan masih kosong</p>
                    <p className="text-[11px] u-muted mt-1">
                      Pilih ukuran custom lalu klik <strong>&quot;Tambah ke Keranjang Pesanan&quot;</strong>.
                    </p>
                  </div>
                ) : (
                  cart.map((item, idx) => (
                    <div key={item.id} className="p-3 rounded-xl space-y-1.5" style={{ background: "var(--card2)", border: "1px solid var(--line)" }}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-extrabold uppercase" style={{ color: "var(--pri-text)" }}>#{idx + 1}</span>
                          <h4 className="font-bold text-[13px] leading-snug">{item.productName}</h4>
                        </div>
                        <button type="button" onClick={() => setCart((c) => c.filter((i) => i.id !== item.id))} className="u-iconbtn" style={{ width: 30, height: 30, border: 0, background: "transparent" }} aria-label="Hapus item">
                          <Icon name="x" size={15} />
                        </button>
                      </div>
                      <p className="text-[11.5px] u-muted">
                        <strong style={{ color: "var(--text)" }}>{item.widthCm}×{item.heightCm} cm</strong> ({item.billedArea.toFixed(2)} m²) • {item.colorName} • {item.glassName}
                      </p>
                      {item.addonsSummary !== "-" && <p className="text-[11px] u-muted">Tambahan: {item.addonsSummary}</p>}
                      <div className="pt-1.5 flex items-center justify-between gap-2" style={{ borderTop: "1px dashed var(--line)" }}>
                        <div className="u-stepper sm">
                          <button type="button" onClick={() => changeCartQty(item.id, -1)} aria-label="Kurangi jumlah item"><Icon name="minus" size={13} /></button>
                          <span className="n" aria-label={`Jumlah ${item.qty}`}>{item.qty}</span>
                          <button type="button" className="p" onClick={() => changeCartQty(item.id, 1)} aria-label="Tambah jumlah item"><Icon name="plus" size={13} /></button>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] u-muted">{item.qty} × {formatRp(item.unitPrice)}</div>
                          <div className="font-extrabold text-[14px] u-mono">{formatRp(item.subtotal)}</div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {cart.length > 0 && (
                <div className="pt-3 space-y-3.5" style={{ borderTop: "1px solid var(--line)" }}>
                  <div className="rounded-xl p-3 flex items-center justify-between" style={{ background: "var(--pri-soft)" }}>
                    <div>
                      <span className="block text-[10.5px] font-bold uppercase" style={{ color: "var(--pri-text)" }}>Grand total pesanan</span>
                      <span className="text-[11.5px] u-muted">Total {cartUnits} Unit ({cart.length} varian)</span>
                    </div>
                    <span className="text-xl font-extrabold u-mono" style={{ color: "var(--pri-text)" }}>{formatRp(cartTotal)}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="k-name" className="u-lbl">Nama pelanggan *</label>
                      <div className="u-field sm"><input id="k-name" type="text" value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Bpk. Ahmad / Proyek A" /></div>
                    </div>
                    <div>
                      <label htmlFor="k-phone" className="u-lbl">No. WhatsApp {phoneRequired ? "*" : "(opsional)"}</label>
                      <div className="u-field sm"><input id="k-phone" type="tel" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="0812-xxxx-xxxx" /></div>
                    </div>
                  </div>

                  <div>
                    <span className="u-lbl">Status transaksi / pembayaran</span>
                    <div className="u-seg full">
                      {(
                        [
                          ["Penawaran", "Penawaran"],
                          ["DP", "DP"],
                          ["Lunas", "Lunas 100%"],
                        ] as [SaleStatus, string][]
                      ).map(([val, label]) => (
                        <label key={val}>
                          <input type="radio" name="k-pay-status" value={val} checked={payStatus === val} onChange={() => setPayStatus(val)} className="sr-only" />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {payStatus === "DP" && (
                    <div className="space-y-2">
                      <div>
                        <label htmlFor="k-dp-amount" className="u-lbl">Nominal DP dibayar (Rp)</label>
                        <div className="u-field big">
                          <span className="u-unit" style={{ marginLeft: 0 }}>Rp</span>
                          <input id="k-dp-amount" type="number" min={1} value={dpAmount} onChange={(e) => setDpAmount(e.target.value)} placeholder="Contoh: 1000000" />
                        </div>
                      </div>
                      {dpNum > 0 && (
                        <div className="u-note warn justify-between">
                          <span>Sisa tagihan</span>
                          <b className="u-mono">{formatRp(dpRemain)}</b>
                        </div>
                      )}
                    </div>
                  )}

                  {isRemote && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="k-cashier" className="u-lbl">Kasir *</label>
                        <div className="u-field sm">
                          <select id="k-cashier" value={activeCashierId} onChange={(e) => setCashierId(e.target.value)}>
                            <option value="" disabled>Pilih nama…</option>
                            {cashiers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="k-pin" className="u-lbl">PIN kasir *</label>
                        <div className="u-field sm">
                          <input id="k-pin" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={6} autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="4–6 digit" />
                        </div>
                      </div>
                      {cashiers.length === 0 && (
                        <div className="u-note warn sm:col-span-2 lg:col-span-1 xl:col-span-2">
                          <Icon name="alert" size={16} /> Belum ada kasir. Owner perlu menambahkannya di menu Kasir &amp; perangkat.
                        </div>
                      )}
                    </div>
                  )}

                  <button type="button" onClick={saveTransaction} disabled={saving} className="u-btn pri w-full hidden lg:inline-flex" style={{ height: 48, fontSize: 15 }}>
                    <Icon name="check" size={18} />
                    <span>{saving ? "Menyimpan…" : "Simpan Transaksi"}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5 hidden lg:grid">
                    <button type="button" onClick={copyWaQuotation} className="u-btn wa sm"><Icon name="chat" size={15} /><span>Salin Penawaran WA</span></button>
                    <button type="button" onClick={previewNota} className="u-btn sm"><Icon name="print" size={15} /><span>Cetak (tanpa simpan)</span></button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Bilah bawah (HP/tablet) */}
      <div className="u-bar lg:hidden" style={{ bottom: "calc(58px + env(safe-area-inset-bottom))" }}>
        {tab === "kasir" ? (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] u-muted truncate">{product?.name || "-"} • {wCm}×{hCm} • {qty} Unit</div>
              <div className="text-lg font-extrabold u-mono" style={{ color: "var(--pri-text)" }}>{formatRp(calc.subtotal)}</div>
            </div>
            <button type="button" onClick={addToCart} className="u-btn pri" style={{ height: 46 }}>
              <Icon name="plus" size={17} /> Tambah
            </button>
          </div>
        ) : cart.length === 0 ? (
          <button type="button" onClick={() => setTab("kasir")} className="u-btn pri w-full" style={{ height: 46 }}>
            <Icon name="back" size={16} /> Pilih produk dulu
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button type="button" onClick={copyWaQuotation} className="u-iconbtn" style={{ width: 46, height: 46, color: "#16a34a" }} aria-label="Salin penawaran WA"><Icon name="chat" size={19} /></button>
            <button type="button" onClick={previewNota} className="u-iconbtn" style={{ width: 46, height: 46 }} aria-label="Cetak tanpa simpan"><Icon name="print" size={19} /></button>
            <button type="button" onClick={saveTransaction} disabled={saving} className="u-btn pri flex-1" style={{ height: 46 }}>
              <Icon name="check" size={17} />
              <span>{saving ? "Menyimpan…" : "Simpan"}</span>
              <span className="u-mono" style={{ opacity: 0.9 }}>{formatRp(cartTotal)}</span>
            </button>
          </div>
        )}
      </div>

      <nav className="u-nav lg:hidden" aria-label="Navigasi kasir">
        <button type="button" className={tab === "kasir" ? "on" : ""} onClick={() => setTab("kasir")} aria-current={tab === "kasir" ? "page" : undefined}>
          <span className="pillbg"><Icon name="grid" size={20} /></span>Kasir
        </button>
        <button type="button" className={tab === "keranjang" ? "on" : ""} onClick={() => setTab("keranjang")} aria-current={tab === "keranjang" ? "page" : undefined}>
          <span className="pillbg"><Icon name="cart" size={20} /></span>Keranjang
          {cart.length > 0 && <span className="u-badge">{cart.length}</span>}
        </button>
        <button type="button" onClick={() => requestSwitchMode("owner")}>
          <span className="pillbg"><Icon name="user" size={20} /></span>Owner
        </button>
      </nav>

      {printSale && <NotaModal sale={printSale} onClose={() => setPrintSale(null)} />}
    </div>
  );
}

function DimInput({
  id,
  label,
  value,
  onChange,
  invalid,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="u-lbl">{label}</label>
      <div className={`u-field big ${invalid ? "invalid" : ""}`}>
        <input id={id} type="number" min={1} max={3000} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} />
        <span className="u-unit">cm</span>
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="font-bold text-white shrink-0">{formatRp(value)}</span>
    </div>
  );
}
