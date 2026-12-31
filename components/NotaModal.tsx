"use client";

import { createPortal } from "react-dom";
import { useEffect } from "react";
import { useStore } from "@/lib/store";
import { formatRp } from "@/lib/format";
import type { Sale } from "@/lib/types";
import Logo from "./Logo";

const TITLE: Record<Sale["status"], string> = {
  Penawaran: "PENAWARAN HARGA",
  DP: "NOTA UANG MUKA (DP)",
  Lunas: "NOTA PENJUALAN",
};

export default function NotaModal({
  sale,
  onClose,
}: {
  sale: Sale;
  onClose: () => void;
}) {
  const { db } = useStore();
  const { storeName, storeAddress, storePhone, logo } = db.settings;

  const remaining =
    sale.status === "DP" ? Math.max(0, sale.grandTotal - sale.dpPaid) : 0;
  const isDraft = sale.id === "DRAFT";
  const totalUnits = sale.items.reduce((s, i) => s + i.qty, 0);

  // Tutup dengan tombol Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="nota-portal fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6">
      <div className="nota-scroll bg-slate-100 w-full max-w-3xl max-h-[94vh] overflow-y-auto rounded-2xl p-3 sm:p-5 space-y-3 shadow-2xl">
        {/* Toolbar (tidak ikut tercetak) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-sm text-slate-900">Pratinjau Nota</h3>
            <p className="text-[11px] text-slate-500">
              Di dialog cetak, pilih printer atau &quot;Simpan sebagai PDF&quot;.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              Cetak / Simpan PDF
            </button>
          </div>
        </div>

        {/* Kertas nota */}
        <div className="nota-paper bg-white text-slate-900 rounded-xl border border-slate-300 shadow-sm p-4 sm:p-8 text-[11px] sm:text-[12px] leading-relaxed">
          {/* Kop */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 border-b-2 border-slate-900 pb-3">
            <div className="flex items-start gap-3 min-w-0">
              {logo && <Logo logo={logo} name={storeName} className="w-14 h-14 shrink-0 !border-0 !rounded-md" />}
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold uppercase tracking-wide break-words">{storeName}</h1>
                {storeAddress && <p className="text-slate-600">{storeAddress}</p>}
                {storePhone && <p className="text-slate-600">Telp/WA: {storePhone}</p>}
              </div>
            </div>
            <div className="sm:text-right sm:shrink-0">
              <div className="text-sm font-extrabold">{TITLE[sale.status]}</div>
              <div className="font-mono font-bold">{isDraft ? "Belum disimpan" : sale.id}</div>
            </div>
          </div>

          {/* Info pelanggan */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 py-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-500">Kepada Yth.</div>
              <div className="font-bold text-sm">{sale.customerName || "Pelanggan"}</div>
              {sale.customerPhone && sale.customerPhone !== "-" && (
                <div className="text-slate-600">WA: {sale.customerPhone}</div>
              )}
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase text-slate-500">Tanggal</div>
              <div className="font-semibold">{sale.date}</div>
              {sale.cashierName && <div className="text-slate-600">Kasir: {sale.cashierName}</div>}
              <div className="text-[10px] font-bold uppercase text-slate-500 mt-1">Status</div>
              <div className="font-semibold">{sale.status}</div>
            </div>
          </div>

          {/* Tabel item */}
          <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-[10.5px] sm:text-[12px]">
            <thead>
              <tr className="bg-slate-100 text-left text-[10px] uppercase">
                <th className="border border-slate-300 px-1 sm:px-2 py-1.5 w-6 sm:w-8 text-center">No</th>
                <th className="border border-slate-300 px-1 sm:px-2 py-1.5">Deskripsi</th>
                <th className="border border-slate-300 px-1 sm:px-2 py-1.5 text-center hidden sm:table-cell">Ukuran</th>
                <th className="border border-slate-300 px-1 sm:px-2 py-1.5 text-center w-10">Qty</th>
                <th className="border border-slate-300 px-1 sm:px-2 py-1.5 text-right">Harga<span className="hidden sm:inline"> Satuan</span></th>
                <th className="border border-slate-300 px-1 sm:px-2 py-1.5 text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((it, idx) => (
                <tr key={idx} className="align-top">
                  <td className="border border-slate-300 px-1 sm:px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-300 px-1 sm:px-2 py-1.5">
                    <div className="font-bold min-w-[80px]">{it.productName}</div>
                    <div className="sm:hidden text-[11px] font-semibold">
                      {it.widthCm}×{it.heightCm} cm ({Number(it.billedArea).toFixed(2)} m²)
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Warna: {it.colorName} • Kaca: {it.glassName}
                    </div>
                    {it.addonsSummary !== "-" && (
                      <div className="text-[11px] text-slate-600">Tambahan: {it.addonsSummary}</div>
                    )}
                  </td>
                  <td className="border border-slate-300 px-1 sm:px-2 py-1.5 text-center whitespace-nowrap hidden sm:table-cell">
                    {it.widthCm}×{it.heightCm} cm
                    <div className="text-[10px] text-slate-500">({Number(it.billedArea).toFixed(2)} m²)</div>
                  </td>
                  <td className="border border-slate-300 px-1 sm:px-2 py-1.5 text-center">{it.qty}</td>
                  <td className="border border-slate-300 px-1 sm:px-2 py-1.5 text-right whitespace-nowrap text-[10px] sm:text-[12px]">{formatRp(it.unitPrice)}</td>
                  <td className="border border-slate-300 px-1 sm:px-2 py-1.5 text-right font-bold whitespace-nowrap text-[10px] sm:text-[12px]">{formatRp(it.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          {/* Total */}
          <div className="avoid-break flex justify-end pt-3">
            <div className="w-full sm:w-72 space-y-1">
              <Row label={`Total (${totalUnits} unit)`} value={formatRp(sale.grandTotal)} bold />
              {sale.status !== "Penawaran" && (
                <>
                  <Row label={sale.status === "Lunas" ? "Dibayar (Lunas)" : "Uang Muka Dibayar"} value={formatRp(sale.dpPaid)} />
                  <Row label="Sisa Tagihan" value={formatRp(remaining)} bold={remaining > 0} />
                </>
              )}
              {sale.status === "Lunas" && (
                <div className="text-right pt-1">
                  <span className="inline-block border-2 border-emerald-600 text-emerald-700 font-extrabold px-3 py-0.5 rounded -rotate-3 tracking-widest">
                    LUNAS
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Catatan & tanda tangan */}
          <div className="avoid-break grid grid-cols-2 gap-6 pt-8 text-center">
            <div>
              <div className="text-slate-600">Pelanggan</div>
              <div className="h-14" />
              <div className="border-t border-slate-400 pt-0.5 font-semibold">
                ( {sale.customerName || "........................"} )
              </div>
            </div>
            <div>
              <div className="text-slate-600">Hormat kami</div>
              <div className="h-14" />
              <div className="border-t border-slate-400 pt-0.5 font-semibold">
                ( {storeName} )
              </div>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 pt-4 border-t border-dashed border-slate-300 mt-5">
            {sale.status === "Penawaran"
              ? "Penawaran ini bersifat estimasi dan dapat berubah sesuai ukuran akhir di lapangan. "
              : ""}
            Harga sudah termasuk paket daun, kusen &amp; aksesoris standar. Pesanan custom tidak dapat dibatalkan setelah produksi dimulai.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${bold ? "font-extrabold text-sm" : ""}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </div>
  );
}
