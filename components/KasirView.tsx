"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { calculate } from "@/lib/calc";
import { copyText, formatDateTime, formatRp } from "@/lib/format";
import type { CartItem, Sale, SaleStatus } from "@/lib/types";
import NotaModal from "./NotaModal";

type Filter = "Semua" | "Pintu" | "Jendela";

const MAX_DIM_CM = 3000;

/** Ambil digit nomor telepon (abaikan spasi, tanda hubung, +, dll). */
function phoneDigits(v: string): string {
  return v.replace(/\D/g, "");
}

export default function KasirView() {
  const { db, createSale, showToast } = useStore();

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

  const visibleProducts = db.products.filter(
    (p) => filter === "Semua" || p.category === filter
  );

  const phoneRequired = payStatus !== "Lunas";
  const sizeInvalid = wCm <= 0 || hCm <= 0 || wCm > MAX_DIM_CM || hCm > MAX_DIM_CM;

  const cartTotal = cart.reduce((s, i) => s + i.subtotal, 0);
  const cartUnits = cart.reduce((s, i) => s + i.qty, 0);

  function adjustQty(delta: number) {
    setQtyStr(String(Math.max(1, Math.min(999, qty + delta))));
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

    // Nomor nota diberikan oleh penyimpanan (server/lokal) agar tidak bentrok
    setSaving(true);
    const sale = await createSale(buildSale("", name));
    setSaving(false);
    if (!sale) return; // pesan galat sudah ditampilkan; keranjang & isian tetap utuh

    setCart([]);
    setCustName("");
    setCustPhone("");
    setDpAmount("");
    setPayStatus("DP");
    setPrintSale(sale); // langsung tampilkan nota untuk dicetak
    showToast(`Transaksi ${sale.id} (${sale.status}) tersimpan ke Panel Owner!`);
  }

  return (
    <div className="flex-1 bg-slate-50 py-4 sm:py-6 px-3 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Judul halaman */}
        <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              Kalkulator Harga Custom
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Masukkan ukuran dalam cm, harga terhitung otomatis dan siap dicetak.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-full">
            Luas minimum {minArea.toFixed(2)} m² / set
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* KIRI */}
          <div className="lg:col-span-7 space-y-4">
            {/* Step 1 */}
            <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2.5"><span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">1</span>Pilih Paket Set Produk uPVC</h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Paket set sudah termasuk daun, kusen uPVC, serta engsel &amp; kunci standar.
                  </p>
                </div>
                <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                  {(["Semua", "Pintu", "Jendela"] as Filter[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFilter(c)}
                      className={`px-3 py-1 rounded-lg text-xs transition ${
                        filter === c
                          ? "font-bold bg-white text-indigo-700 shadow-sm"
                          : "font-semibold text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleProducts.length === 0 && (
                  <div className="col-span-full text-xs text-slate-400 text-center py-4">
                    Tidak ada produk pada kategori ini.
                  </div>
                )}
                {visibleProducts.map((p) => {
                  const active = p.id === product?.id;
                  const badge =
                    p.type === "Sliding"
                      ? "bg-amber-100 text-amber-800"
                      : p.type === "Fixed"
                      ? "bg-purple-100 text-purple-800"
                      : "bg-indigo-100 text-indigo-800";
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProductId(p.id)}
                      aria-pressed={active}
                      className={`text-left p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                        active
                          ? "border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-600/20"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${badge}`}>
                            {p.category} • {p.type}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            {p.leaves > 0 ? `${p.leaves} Daun` : "Kusen Mati"}
                          </span>
                        </div>
                        <div className="font-bold text-xs text-slate-900 leading-snug">{p.name}</div>
                        <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">
                          {p.desc || "Set lengkap daun + kusen"}
                        </p>
                      </div>
                      <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-slate-400">Tarif Set:</span>
                        <span className={`text-xs font-extrabold ${active ? "text-indigo-700" : "text-slate-800"}`}>
                          {formatRp(p.pricePerSqm)}/m²
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 2 */}
            <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2.5"><span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">2</span>Ukuran Custom (cm) &amp; Jumlah Unit</h2>
                <span className="text-[11px] font-bold bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-md">
                  Input dalam Sentimeter
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <DimInput id="k-width" label="Lebar (cm)" value={width} onChange={setWidth} />
                <DimInput id="k-height" label="Tinggi (cm)" value={height} onChange={setHeight} />
                <div>
                  <label htmlFor="k-qty" className="block text-xs font-bold text-slate-700 mb-1">
                    Jumlah (Qty)
                  </label>
                  <div className="flex items-center h-[46px] bg-slate-50 border border-slate-300 rounded-xl overflow-hidden">
                    <button type="button" onClick={() => adjustQty(-1)} className="w-9 h-full font-extrabold text-slate-600 hover:bg-slate-200 transition">
                      −
                    </button>
                    <input
                      id="k-qty"
                      type="number"
                      min={1}
                      max={999}
                      value={qtyStr}
                      onChange={(e) => setQtyStr(e.target.value)}
                      className="w-full text-center bg-transparent font-extrabold text-base text-slate-900 outline-none"
                    />
                    <button type="button" onClick={() => adjustQty(1)} className="w-9 h-full font-extrabold text-indigo-600 hover:bg-indigo-100 transition">
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200/80 flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Luas Aktual:</span>
                    <span className="font-mono font-bold text-slate-800 text-sm">{calc.actualArea.toFixed(2)} m²</span>
                  </div>
                  <div className="bg-indigo-50/80 p-2.5 rounded-lg border border-indigo-200 flex items-center justify-between">
                    <span className="text-indigo-800 font-semibold">Luas Ditagih:</span>
                    <span className="font-mono font-extrabold text-indigo-700 text-sm">{calc.billedArea.toFixed(2)} m²</span>
                  </div>
                </div>

                {sizeInvalid && (
                  <div role="alert" className="bg-rose-50 border border-rose-300 text-rose-800 rounded-lg px-3 py-2 text-xs font-semibold">
                    Lebar dan tinggi harus lebih dari 0 dan maksimal {MAX_DIM_CM} cm.
                  </div>
                )}

                {calc.isMinApplied && (
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-3 py-2 flex items-center gap-2 text-xs font-semibold">
                    <svg className="w-4 h-4 text-amber-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <span>
                      Luas aktual ({calc.actualArea.toFixed(2)} m²) di bawah batas minimum toko. Otomatis dihitung {minArea.toFixed(2)} m².
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Step 3 */}
            <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2.5"><span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">3</span>Warna Profil uPVC</h2>
                <span className="text-[11px] text-slate-400 font-medium">Tambahan tarif / m²</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {db.colors.map((c) => {
                  const active = c.id === color?.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setColorId(c.id)}
                      aria-pressed={active}
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                        active
                          ? "border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-600/20"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full shrink-0 border border-slate-300 shadow-sm" style={{ backgroundColor: c.hex }} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{c.name}</div>
                        <div className={`text-[10px] font-semibold ${active ? "text-indigo-700" : "text-slate-500"}`}>
                          {c.extraPerSqm === 0 ? "+Rp 0/m²" : `+${formatRp(c.extraPerSqm)}/m²`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 4 */}
            <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2.5"><span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">4</span>Variasi Kaca</h2>
                <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-md">
                  Dikalikan <span>{calc.billedArea.toFixed(2)}</span> m²
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {db.glass.map((g) => {
                  const active = g.id === glass?.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGlassId(g.id)}
                      aria-pressed={active}
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                        active
                          ? "border-emerald-600 bg-emerald-50/70 text-slate-900"
                          : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${active ? "border-emerald-600" : "border-slate-300"}`}>
                          {active && <span className="w-2 h-2 rounded-full bg-emerald-600" />}
                        </span>
                        <span className="text-xs font-semibold truncate">{g.name}</span>
                      </div>
                      <span className={`text-[11px] font-bold shrink-0 ${active ? "text-emerald-700" : "text-slate-500"}`}>
                        +{formatRp(g.pricePerSqm)}/m²
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 5 */}
            <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2.5"><span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">5</span>Aksesoris &amp; Jasa Tambahan</h2>
                <span className="text-[11px] text-slate-400 font-medium">Dihitung per unit/set</span>
              </div>
              <div className="space-y-2">
                {db.addons.length === 0 && (
                  <p className="text-xs text-slate-400">Tidak ada aksesoris tambahan.</p>
                )}
                {db.addons.map((a) => {
                  const q = addonQtys[a.id] || 0;
                  const checked = q > 0;
                  return (
                    <div
                      key={a.id}
                      className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                        checked ? "border-indigo-600 bg-indigo-50/60" : "border-slate-200 bg-white"
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggleAddon(a.id)}
                        className="cursor-pointer flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checked ? "bg-indigo-600 border-indigo-600 text-white" : "border-slate-300 bg-white"}`}>
                          {checked && (
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">{a.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatRp(a.price)} / {a.unit}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button type="button" onClick={() => changeAddonQty(a.id, -1)} className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs">
                          −
                        </button>
                        <span className="w-6 text-center text-xs font-extrabold text-slate-900">{q}</span>
                        <button type="button" onClick={() => changeAddonQty(a.id, 1)} className="w-7 h-7 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs">
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* KANAN */}
          <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-16">
            <section className="bg-gradient-to-br from-indigo-700 via-indigo-800 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-lg space-y-3.5">
              <div className="flex items-start justify-between gap-2 border-b border-white/15 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    Estimasi Item Saat Ini
                  </span>
                  <h3 className="font-bold text-sm text-white mt-0.5">
                    {product?.name || "-"} ({wCm}×{hCm} cm)
                  </h3>
                </div>
                <span className="text-xs font-extrabold bg-white/15 px-2.5 py-1 rounded-full shrink-0">{qty} Unit</span>
              </div>

              <div className="space-y-1.5 text-xs text-indigo-100">
                <Line label={`Profil Set (${calc.billedArea.toFixed(2)} m² × ${formatRp(product?.pricePerSqm || 0)})`} value={calc.baseCost} />
                <Line label={`Warna (${color?.name || "-"})`} value={calc.colorCost} />
                <Line label={`Kaca (${glass?.name || "-"})`} value={calc.glassCost} />
                <Line label={`Aksesoris & Jasa (${calc.chosenAddons.length} jenis)`} value={calc.addonCost} />
              </div>

              <div className="pt-3 border-t border-white/15 space-y-1">
                <div className="flex justify-between text-xs text-indigo-200">
                  <span>Harga Satuan (1 Set):</span>
                  <span className="font-bold text-white">{formatRp(calc.unitPrice)}</span>
                </div>
                <div className="flex justify-between items-end">
                  <span className="text-xs font-semibold text-emerald-200">Subtotal Item ({qty} Unit):</span>
                  <span className="text-2xl font-extrabold text-amber-300 tracking-tight">{formatRp(calc.subtotal)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={addToCart}
                className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                <span>Tambah ke Keranjang Pesanan</span>
              </button>
            </section>

            <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/90 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <h2 className="text-sm font-bold text-slate-900">Keranjang Pesanan Pelanggan</h2>
                </div>
                <span className="text-[11px] font-bold bg-indigo-100 text-indigo-800 px-2.5 py-0.5 rounded-full">{cart.length} Item</span>
              </div>

              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5">
                {cart.length === 0 ? (
                  <div className="text-center py-6 px-3 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                    <p className="text-xs font-bold text-slate-500">Keranjang pesanan masih kosong</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Pilih ukuran custom di sebelah kiri lalu klik <strong>&quot;Tambah ke Keranjang Pesanan&quot;</strong>.
                    </p>
                  </div>
                ) : (
                  cart.map((item, idx) => (
                    <div key={item.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-extrabold text-indigo-600 uppercase">
                            #{idx + 1} • {item.qty} Unit
                          </span>
                          <h4 className="font-bold text-xs text-slate-900 leading-snug">{item.productName}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCart((c) => c.filter((i) => i.id !== item.id))}
                          className="text-slate-400 hover:text-rose-600 p-1"
                          aria-label="Hapus item"
                        >
                          ✕
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Ukuran: <strong>{item.widthCm}×{item.heightCm} cm</strong> ({item.billedArea.toFixed(2)} m²) • {item.colorName} • {item.glassName}
                      </p>
                      {item.addonsSummary !== "-" && (
                        <p className="text-[10px] text-slate-500">Tambahan: {item.addonsSummary}</p>
                      )}
                      <div className="pt-1 border-t border-slate-200 flex justify-between text-xs">
                        <span className="text-slate-500">{item.qty} × {formatRp(item.unitPrice)}</span>
                        <span className="font-extrabold text-slate-900">{formatRp(item.subtotal)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {cart.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex items-center justify-between">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-indigo-700">Grand Total Pesanan</span>
                      <span className="text-[11px] text-slate-600">Total {cartUnits} Unit ({cart.length} varian)</span>
                    </div>
                    <span className="text-xl font-extrabold text-indigo-700">{formatRp(cartTotal)}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Pelanggan *</label>
                      <input
                        type="text"
                        value={custName}
                        onChange={(e) => setCustName(e.target.value)}
                        placeholder="Bpk. Ahmad / Proyek A"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-indigo-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="k-phone" className="block text-[11px] font-bold text-slate-700 mb-1">
                        No. WhatsApp {phoneRequired ? "*" : "(opsional)"}
                      </label>
                      <input
                        id="k-phone"
                        type="tel"
                        value={custPhone}
                        onChange={(e) => setCustPhone(e.target.value)}
                        placeholder="0812-xxxx-xxxx"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-indigo-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Status Transaksi / Pembayaran</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["Penawaran", "Penawaran", "peer-checked:border-slate-800 peer-checked:bg-slate-800 peer-checked:text-white"],
                          ["DP", "DP (Uang Muka)", "peer-checked:border-amber-600 peer-checked:bg-amber-50 peer-checked:text-amber-900"],
                          ["Lunas", "Lunas 100%", "peer-checked:border-emerald-600 peer-checked:bg-emerald-50 peer-checked:text-emerald-900"],
                        ] as [SaleStatus, string, string][]
                      ).map(([val, label, cls]) => (
                        <label key={val} className="cursor-pointer">
                          <input
                            type="radio"
                            name="k-pay-status"
                            value={val}
                            checked={payStatus === val}
                            onChange={() => setPayStatus(val)}
                            className="peer sr-only"
                          />
                          <div className={`py-2 px-2 rounded-xl border border-slate-300 text-center text-[11px] font-bold transition ${cls}`}>
                            {label}
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  {payStatus === "DP" && (
                    <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-2.5">
                      <label htmlFor="k-dp-amount" className="block text-[11px] font-bold text-amber-900 mb-1">
                        Nominal DP Dibayar (Rp)
                      </label>
                      <input
                        id="k-dp-amount"
                        type="number"
                        min={1}
                        value={dpAmount}
                        onChange={(e) => setDpAmount(e.target.value)}
                        placeholder="Contoh: 1000000"
                        className="w-full bg-white border border-amber-300 rounded-lg px-3 py-1.5 text-xs font-extrabold text-slate-900 outline-none focus:border-amber-600"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={copyWaQuotation}
                      className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
                    >
                      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                      </svg>
                      <span>Salin Penawaran WA</span>
                    </button>
                    <button
                      type="button"
                      onClick={saveTransaction}
                      disabled={saving}
                      className="py-3 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition disabled:opacity-60 disabled:cursor-wait"
                    >
                      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      <span>{saving ? "Menyimpan…" : "Simpan Transaksi"}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={previewNota}
                    className="w-full py-2.5 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                    </svg>
                    <span>Cetak Penawaran / Nota (tanpa simpan)</span>
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
      {printSale && <NotaModal sale={printSale} onClose={() => setPrintSale(null)} />}
    </div>
  );
}

function DimInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-slate-700 mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          min={1}
          max={3000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-slate-50 border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 rounded-xl px-3 py-2.5 text-base sm:text-lg font-extrabold text-slate-900 outline-none"
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">cm</span>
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
