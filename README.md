# uPVC Master POS (Next.js)

Kasir & admin toko uPVC: kalkulator harga custom (cm → m²), keranjang pesanan,
penawaran WhatsApp, panel Owner (CRUD master data, penjualan, pelunasan, CSV).

Stack: Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 3.

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:3000
npm run build && npm start
```

## Struktur

```
app/            layout, halaman, globals.css
components/     AppShell, AppHeader, KasirView, OwnerView, CrudModal, NotaModal, Modals, ui
lib/            types, defaultData, calc (rumus harga), format, auth, store (state + localStorage)
```

- Data tersimpan di `localStorage` (kunci `upvc_master_pos_v2`), sama seperti versi HTML.
- Logika harga ada di `lib/calc.ts`: luas ditagih = max(luas minimum, lebar × tinggi);
  profil, warna, dan kaca dikali luas ditagih; aksesoris dihitung per satuan.
- Login Owner: saat pertama kali klik **Owner**, buat kata sandi (min. 6 karakter). Disimpan sebagai hash + salt di `localStorage`, sesi di `sessionStorage`. Ini melindungi tampilan saja; untuk keamanan data gunakan Supabase Auth + RLS.
- Untuk produksi, ganti `localStorage` di `lib/store.tsx` dengan API + database.
