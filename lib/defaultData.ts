import type { Database } from "./types";

export const STORAGE_KEY = "upvc_master_pos_v2";

export const DEFAULT_DATA: Database = {
  settings: {
    storeName: "Toko Kusen uPVC Mandiri",
    minAreaSqm: 1.0,
    storeAddress: "",
    storePhone: "",
  },
  products: [
    { id: "prd-1", name: "Pintu Swing 1 Daun Set", category: "Pintu", type: "Swing", leaves: 1, pricePerSqm: 1150000, desc: "1 Daun Pintu + Kusen uPVC + Engsel & Kunci Standar" },
    { id: "prd-2", name: "Pintu Swing 2 Daun Kupu Tarung Set", category: "Pintu", type: "Swing", leaves: 2, pricePerSqm: 1300000, desc: "2 Daun Pintu + Kusen + Grendel Tanam & Kunci Standar" },
    { id: "prd-3", name: "Pintu Sliding 1 Daun Set", category: "Pintu", type: "Sliding", leaves: 1, pricePerSqm: 1350000, desc: "1 Daun Geser + Rel Aluminium Heavy Duty + Kunci Kait" },
    { id: "prd-4", name: "Pintu Sliding 2 Daun Set", category: "Pintu", type: "Sliding", leaves: 2, pricePerSqm: 1450000, desc: "2 Daun Geser + Rel Ganda + Kunci Kait Standar" },
    { id: "prd-5", name: "Jendela Casement Swing/Jungkit 1 Daun Set", category: "Jendela", type: "Swing", leaves: 1, pricePerSqm: 850000, desc: "1 Daun Jendela + Kusen + Engsel Friction Stay & Rambuncis" },
    { id: "prd-6", name: "Jendela Casement 2 Daun Set", category: "Jendela", type: "Swing", leaves: 2, pricePerSqm: 950000, desc: "2 Daun Jendela + Tiang Tengah + Engsel & Rambuncis Standar" },
    { id: "prd-7", name: "Jendela Sliding 2 Daun Set", category: "Jendela", type: "Sliding", leaves: 2, pricePerSqm: 1050000, desc: "2 Daun Geser + Rel Jendela + Kunci Pengait Standar" },
    { id: "prd-8", name: "Kusen Kaca Mati / Fixed Set", category: "Jendela", type: "Fixed", leaves: 0, pricePerSqm: 650000, desc: "Frame Kusen uPVC + List Kaca (Glass Bead) Standar" },
  ],
  colors: [
    { id: "col-1", name: "Putih Standar", hex: "#ffffff", extraPerSqm: 0 },
    { id: "col-2", name: "Cokelat Gelap", hex: "#4a2e1b", extraPerSqm: 120000 },
    { id: "col-3", name: "Hitam Matte", hex: "#1e1e1e", extraPerSqm: 120000 },
    { id: "col-4", name: "Motif Serat Kayu", hex: "#9a5b25", extraPerSqm: 250000 },
  ],
  glass: [
    { id: "gls-1", name: "Tanpa Kaca / Panel uPVC", pricePerSqm: 0 },
    { id: "gls-2", name: "Kaca Polos 5mm", pricePerSqm: 150000 },
    { id: "gls-3", name: "Kaca Riben 5mm", pricePerSqm: 180000 },
    { id: "gls-4", name: "Kaca Es / Buram 5mm", pricePerSqm: 200000 },
    { id: "gls-5", name: "Kaca Tempered 8mm", pricePerSqm: 420000 },
  ],
  addons: [
    { id: "add-1", name: "Handle & Kunci Multipoint Premium", unit: "set", price: 225000 },
    { id: "add-2", name: "Kawat Nyamuk / Insect Screen", unit: "unit", price: 250000 },
    { id: "add-3", name: "Jasa Pasang & Sealant", unit: "titik", price: 150000 },
  ],
  sales: [
    {
      id: "INV-26001",
      date: "08 Des 2026 09:15",
      createdAt: "2026-12-08T02:15:00.000Z",
      customerName: "Bpk. Hendra Wijaya",
      customerPhone: "0812-7788-9900",
      status: "DP",
      grandTotal: 5575300,
      dpPaid: 2000000,
      items: [
        {
          productName: "Pintu Swing 1 Daun Set",
          widthCm: 90,
          heightCm: 210,
          billedArea: 1.89,
          colorName: "Hitam Matte",
          glassName: "Tanpa Kaca / Panel uPVC",
          addonsSummary: "Handle & Kunci Multipoint Premium (1 set), Jasa Pasang & Sealant (1 titik)",
          qty: 1,
          unitPrice: 2775300,
          subtotal: 2775300,
        },
        {
          productName: "Jendela Casement Swing/Jungkit 1 Daun Set",
          widthCm: 60,
          heightCm: 120,
          billedArea: 1.0,
          colorName: "Hitam Matte",
          glassName: "Kaca Riben 5mm",
          addonsSummary: "Kawat Nyamuk / Insect Screen (1 unit)",
          qty: 2,
          unitPrice: 1400000,
          subtotal: 2800000,
        },
      ],
    },
    {
      id: "INV-26002",
      date: "07 Des 2026 15:40",
      createdAt: "2026-12-07T08:40:00.000Z",
      customerName: "Ibu Ratna Sari (Cluster Melati)",
      customerPhone: "0852-1122-3344",
      status: "Lunas",
      grandTotal: 5376000,
      dpPaid: 5376000,
      items: [
        {
          productName: "Pintu Sliding 2 Daun Set",
          widthCm: 160,
          heightCm: 210,
          billedArea: 3.36,
          colorName: "Putih Standar",
          glassName: "Kaca Polos 5mm",
          addonsSummary: "-",
          qty: 1,
          unitPrice: 5376000,
          subtotal: 5376000,
        },
      ],
    },
  ],
};

export function cloneDefault(): Database {
  return JSON.parse(JSON.stringify(DEFAULT_DATA));
}
