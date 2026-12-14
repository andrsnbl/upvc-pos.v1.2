"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { ModalShell, btnGhost, btnPrimary, inputCls, labelCls } from "./ui";
import type {
  Addon,
  Category,
  ColorOption,
  CrudEntity,
  GlassOption,
  Product,
  ProductType,
} from "@/lib/types";

const INPUT = inputCls;
const LABEL = labelCls;

export default function CrudModal({
  entity,
  editId,
  onClose,
}: {
  entity: CrudEntity;
  editId: string | null;
  onClose: () => void;
}) {
  const { db, saveEntity } = useStore();
  const isEdit = !!editId;

  const product = entity === "product" ? db.products.find((p) => p.id === editId) : undefined;
  const color = entity === "color" ? db.colors.find((c) => c.id === editId) : undefined;
  const glass = entity === "glass" ? db.glass.find((g) => g.id === editId) : undefined;
  const addon = entity === "addon" ? db.addons.find((a) => a.id === editId) : undefined;

  // product
  const [nameErr, setNameErr] = useState("");
  const [pName, setPName] = useState(product?.name ?? "");
  const [pCat, setPCat] = useState<Category>(product?.category ?? "Pintu");
  const [pType, setPType] = useState<ProductType>(product?.type ?? "Swing");
  const [pLeaves, setPLeaves] = useState(String(product?.leaves ?? 1));
  const [pPrice, setPPrice] = useState(product ? String(product.pricePerSqm) : "");
  const [pDesc, setPDesc] = useState(product?.desc ?? "Daun + Kusen uPVC + Engsel & Kunci Standar");

  // color
  const [cName, setCName] = useState(color?.name ?? "");
  const [cHex, setCHex] = useState(color?.hex ?? "#475569");
  const [cPrice, setCPrice] = useState(String(color?.extraPerSqm ?? 150000));

  // glass
  const [gName, setGName] = useState(glass?.name ?? "");
  const [gPrice, setGPrice] = useState(glass ? String(glass.pricePerSqm) : "");

  // addon
  const [aName, setAName] = useState(addon?.name ?? "");
  const [aUnit, setAUnit] = useState(addon?.unit ?? "set");
  const [aPrice, setAPrice] = useState(addon ? String(addon.price) : "");

  const titles: Record<CrudEntity, [string, string]> = {
    product: ["Tambah Paket Produk Set", "Edit Paket Produk Set"],
    color: ["Tambah Warna Profil uPVC", "Edit Warna Profil uPVC"],
    glass: ["Tambah Variasi Kaca", "Edit Variasi Kaca"],
    addon: ["Tambah Aksesoris / Jasa", "Edit Aksesoris / Jasa"],
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const nameNow =
      entity === "product" ? pName : entity === "color" ? cName : entity === "glass" ? gName : aName;
    if (!nameNow.trim()) {
      setNameErr("Nama tidak boleh kosong atau hanya spasi.");
      return;
    }
    setNameErr("");
    if (entity === "product") {
      const payload: Product = {
        id: editId || "prd-" + Date.now(),
        name: pName.trim(),
        category: pCat,
        type: pType,
        leaves: parseInt(pLeaves, 10) || 0,
        pricePerSqm: parseFloat(pPrice) || 0,
        desc: pDesc.trim(),
      };
      saveEntity("product", payload, isEdit);
    } else if (entity === "color") {
      const payload: ColorOption = {
        id: editId || "col-" + Date.now(),
        name: cName.trim(),
        hex: cHex,
        extraPerSqm: parseFloat(cPrice) || 0,
      };
      saveEntity("color", payload, isEdit);
    } else if (entity === "glass") {
      const payload: GlassOption = {
        id: editId || "gls-" + Date.now(),
        name: gName.trim(),
        pricePerSqm: parseFloat(gPrice) || 0,
      };
      saveEntity("glass", payload, isEdit);
    } else {
      const payload: Addon = {
        id: editId || "add-" + Date.now(),
        name: aName.trim(),
        unit: aUnit.trim() || "set",
        price: parseFloat(aPrice) || 0,
      };
      saveEntity("addon", payload, isEdit);
    }
    onClose();
  }

  return (
    <ModalShell title={titles[entity][isEdit ? 1 : 0]} onClose={onClose}>
        <form onSubmit={submit} className="space-y-3.5">
          {nameErr && (
            <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {nameErr}
            </p>
          )}
          <div className="space-y-3">
            {entity === "product" && (
              <>
                <div>
                  <label className={LABEL}>Nama Produk Set *</label>
                  <input className={INPUT} required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Contoh: Pintu Lipat 4 Daun Set" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className={LABEL}>Kategori</label>
                    <select className={INPUT} value={pCat} onChange={(e) => setPCat(e.target.value as Category)}>
                      <option value="Pintu">Pintu</option>
                      <option value="Jendela">Jendela</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL}>Tipe Buka</label>
                    <select className={INPUT} value={pType} onChange={(e) => setPType(e.target.value as ProductType)}>
                      <option value="Swing">Swing</option>
                      <option value="Sliding">Sliding</option>
                      <option value="Fixed">Fixed</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL}>Jml Daun</label>
                    <input className={INPUT} type="number" min={0} max={12} value={pLeaves} onChange={(e) => setPLeaves(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className={LABEL}>Harga Dasar Set per m² (Rp) *</label>
                  <input className={`${INPUT} font-semibold`} type="number" required min={0} value={pPrice} onChange={(e) => setPPrice(e.target.value)} placeholder="1200000" />
                </div>
                <div>
                  <label className={LABEL}>Deskripsi Kelengkapan Set</label>
                  <input className={INPUT} type="text" value={pDesc} onChange={(e) => setPDesc(e.target.value)} />
                </div>
              </>
            )}

            {entity === "color" && (
              <>
                <div>
                  <label className={LABEL}>Nama Warna Profil *</label>
                  <input className={INPUT} required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Contoh: Abu-Abu Anthracite" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL}>Pilih Warna (Hex)</label>
                    <input type="color" value={cHex} onChange={(e) => setCHex(e.target.value)} className="w-full h-[42px] bg-white border border-slate-200 rounded-xl p-1 cursor-pointer" />
                  </div>
                  <div>
                    <label className={LABEL}>Tambahan / m² (Rp) *</label>
                    <input className={`${INPUT} font-semibold`} type="number" required min={0} value={cPrice} onChange={(e) => setCPrice(e.target.value)} />
                  </div>
                </div>
              </>
            )}

            {entity === "glass" && (
              <>
                <div>
                  <label className={LABEL}>Nama &amp; Ketebalan Kaca *</label>
                  <input className={INPUT} required value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Contoh: Double Glass Tempered 5+12A+5mm" />
                </div>
                <div>
                  <label className={LABEL}>Tarif Tambahan per m² (Rp) *</label>
                  <input className={`${INPUT} font-semibold`} type="number" required min={0} value={gPrice} onChange={(e) => setGPrice(e.target.value)} placeholder="250000" />
                </div>
              </>
            )}

            {entity === "addon" && (
              <>
                <div>
                  <label className={LABEL}>Nama Aksesoris atau Jasa *</label>
                  <input className={INPUT} required value={aName} onChange={(e) => setAName(e.target.value)} placeholder="Contoh: Door Closer Hidrolik" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL}>Satuan Hitung *</label>
                    <input className={INPUT} required value={aUnit} onChange={(e) => setAUnit(e.target.value)} placeholder="set / unit / titik" />
                  </div>
                  <div>
                    <label className={LABEL}>Harga Satuan (Rp) *</label>
                    <input className={`${INPUT} font-semibold`} type="number" required min={0} value={aPrice} onChange={(e) => setAPrice(e.target.value)} placeholder="200000" />
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button type="button" onClick={onClose} className={btnGhost}>
              Batal
            </button>
            <button type="submit" className={btnPrimary}>
              Simpan Data
            </button>
          </div>
        </form>
    </ModalShell>
  );
}
