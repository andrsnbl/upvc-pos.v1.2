# Deploy uPVC Master POS: Supabase + Vercel

Panduan ini membuat aplikasi memakai **database Supabase** (data dipakai bersama semua
perangkat) dan di-host di **Vercel**. Untuk deploy ke VPS tanpa database, lihat `DEPLOY.md`.

## Cara kerjanya

| Pihak | Boleh | Tidak boleh |
|---|---|---|
| **Kasir** (perangkat terdaftar + PIN pribadi) | Membaca harga & master data, membuat transaksi (nomor nota dibuat server; nama kasir & perangkat tercatat) | Membaca riwayat transaksi, mengubah harga, menghapus apa pun |
| **Perangkat tak terdaftar / dicabut** | Hanya layar "Daftarkan perangkat" | Membaca harga atau menyimpan transaksi |
| **Owner** (login Supabase Auth) | Semuanya: master data, riwayat, pengaturan, cadangan | n/a |

Aturan itu dijaga **di database (RLS)**, bukan di tampilan. Kunci `anon` yang ada di browser
memang publik dan tidak berbahaya selama RLS aktif (migrasi sudah mengaktifkannya).

Bila tiga variabel lingkungan Supabase kosong, aplikasi otomatis memakai mode lama
(localStorage). Jadi pengembangan lokal tanpa Supabase tetap bisa.

---

## Bagian A. Siapkan Supabase (±15 menit)

### A1. Buat proyek baru khusus POS
1. Masuk ke <https://supabase.com/dashboard> > **New project**.
2. Nama bebas (mis. `upvc-pos`), pilih region terdekat (**Southeast Asia (Singapore)**),
   buat **Database Password** yang kuat dan simpan di pengelola kata sandi.
3. Tunggu proyek berstatus aktif (1–2 menit).

> Sebaiknya jangan memakai proyek lain (mis. situs portofolio): kunci API dan akun Auth-nya
> akan ikut tercampur.

### A2. Jalankan skema
1. Menu **SQL Editor** > **New query**.
2. Buka file `supabase/migrations/20261214000000_init_pos.sql` di repo, salin **seluruh isinya**,
   tempel, klik **Run**. Harus muncul `Success`.
3. Query baru lagi: salin isi `supabase/seed.sql` (harga & produk contoh), **Run**.
   Ubah harga sesuai toko Anda nanti lewat Panel Owner.
4. Query baru lagi: salin isi `supabase/migrations/20261216000000_add_logo.sql`, **Run**.
   Ini menambah kolom logo toko (menu Panel Owner > Pengaturan > Logo Toko). Aman dijalankan ulang.
5. Query baru lagi: salin isi `supabase/migrations/20261223000000_harden_create_sale.sql`, **Run**.
   Ini membatasi fungsi pembuat transaksi kasir: ukuran data, maksimal 20 transaksi/menit
   (300/jam) untuk seluruh toko, dan total tagihan harus sama dengan jumlah item.

6. Query baru lagi: salin isi `supabase/migrations/20261226000000_cashier_device_access.sql`, **Run**.
   Ini menutup akses anonim dan menambah **kasir ber-PIN** + **perangkat terdaftar**
   (tabel `cashiers`, `devices`, `enroll_codes`; kolom pembuat pada `sales`). Setelah ini kasir
   tidak bisa lagi membaca harga atau menyimpan transaksi tanpa perangkat terdaftar dan PIN.
   Jalankan langkah ini **bersamaan dengan deploy versi aplikasi terbaru** (versi lama
   tidak kompatibel). Aman dijalankan ulang.

Hasil: tabel `settings, products, colors, glass, addons, sales, owners, cashiers, devices,
enroll_codes`, fungsi `create_sale_device`, `enroll_device`, `kasir_bootstrap`, `owner_*`,
`replace_all_data`, `is_owner`, dan seluruh kebijakan RLS.

### A2b. Menyiapkan kasir dan perangkat (setelah migrasi 6)

1. Login Owner > menu **Kasir & perangkat** > **Tambah kasir** (nama + PIN 4-6 digit) untuk tiap kasir.
2. Di tablet/HP kasir: buka alamat situs. Muncul layar **Daftarkan perangkat kasir**.
3. Di panel Owner klik **Buat kode pendaftaran** (berlaku 10 menit, sekali pakai), masukkan kode itu
   di perangkat kasir beserta nama perangkat (mis. "Tablet Kasir 1").
4. Perangkat Owner sendiri bisa didaftarkan tanpa kode: login Owner, buka tab Kasir, lalu
   **Daftarkan perangkat ini**.
5. Setiap menyimpan transaksi, kasir memilih nama dan mengetik PIN. 5 PIN salah mengunci kasir
   5 menit (Owner bisa membuka dengan mengganti PIN). Perangkat hilang? **Cabut akses** di panel Owner.


### A3. Buat akun Owner
1. **Authentication** > **Users** > **Add user** > **Create new user**.
2. Isi email dan kata sandi Owner, centang **Auto Confirm User**. Catat emailnya.
3. **Authentication** > **Sign In / Providers** (atau **Settings**) > matikan
   **Allow new users to sign up**. Ini penting: supaya orang lain tidak bisa mendaftar akun.
4. Daftarkan akun itu sebagai owner. Di **SQL Editor** jalankan (ganti emailnya):

```sql
insert into public.owners (user_id)
select id from auth.users where email = 'owner@tokoanda.id';
```

Harus tertulis `1 row` (bila 0, email salah ketik).

> Akun yang ada di Auth tetapi **tidak** ada di tabel `owners` tidak punya akses apa pun ke data.

### A4. Ambil URL dan kunci API
**Project Settings** > **API** (atau tombol **Connect**):
- **Project URL**: `https://xxxx.supabase.co`
- **anon / publishable key**: dipakai di aplikasi.

**Jangan** pernah memasukkan kunci `service_role` atau `secret` ke aplikasi atau Vercel.

---

## Bagian B. Coba di komputer sendiri (opsional, disarankan)

```bash
git clone https://github.com/andrsnbl/upvc-pos.v1.2.git
cd upvc-pos.v1.2
cp .env.example .env.local      # isi 3 nilai dari Bagian A
npm ci
npm run dev                     # buka http://localhost:3000
```

Cek cepat: kalkulator menampilkan produk dari database; klik **Owner** dan masuk dengan
email di `NEXT_PUBLIC_OWNER_EMAIL` + kata sandi dari A3.

---

## Bagian C. Deploy ke Vercel (±10 menit)

1. <https://vercel.com> > **Add New…** > **Project** > hubungkan akun GitHub > pilih repo
   `upvc-pos.v1.2` > **Import**.
2. **Framework Preset** otomatis *Next.js*. Biarkan Build Command dan Output Directory default.
3. Buka bagian **Environment Variables**, tambahkan tiga variabel (untuk Production, Preview,
   dan Development):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL dari A4 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key dari A4 |
| `NEXT_PUBLIC_OWNER_EMAIL` | email Owner dari A3 |

4. Klik **Deploy**. Selesai dalam ±1–2 menit; Vercel memberi alamat `https://nama-proyek.vercel.app`.
5. (Opsional) **Settings** > **Domains** untuk memakai domain sendiri.

**Penting:** nilai `NEXT_PUBLIC_*` ditanam saat *build*. Bila Anda mengubahnya di Vercel,
lakukan **Redeploy** (Deployments > ⋯ > Redeploy), kalau tidak, perubahan tidak berlaku.

Setiap `git push` ke `main` akan otomatis men-deploy versi baru.

### Catatan paket Vercel
Paket **Hobby** gratis. Syarat penggunaannya tidak terbaca jelas di halaman dokumentasi yang
saya periksa, dan umumnya Hobby ditujukan untuk pemakaian pribadi/non-komersial. Karena POS ini
dipakai untuk usaha, **baca [Terms of Service Vercel](https://vercel.com/legal/terms) dan
[harga paket](https://vercel.com/pricing)** sebelum memutuskan; paket **Pro** berbayar per
pengguna (di dokumen tertulis $20/pengguna/bulan).

---

## Bagian D. Pindahkan data lama (bila sebelumnya memakai versi localStorage)

1. Buka **aplikasi lama** (alamat lama / VPS) > **Owner** > **Pengaturan** >
   **Unduh Cadangan (JSON)**.
2. Buka **aplikasi baru** di Vercel > **Owner** > **Pengaturan** >
   **Pulihkan dari Cadangan…** > pilih berkas tadi > konfirmasi.

Seluruh master data dan riwayat transaksi masuk ke database dalam satu transaksi: bila ada data
yang tidak valid, **tidak ada yang berubah**. Nomor nota berikutnya otomatis melanjutkan dari
nomor tertinggi yang ada.

> Data localStorage terikat pada alamat situsnya. Jangan hapus data browser di aplikasi lama
> sebelum cadangan berhasil dipulihkan.

---

## Bagian E. Daftar periksa sebelum dipakai

- [ ] Halaman terbuka dan kalkulator menampilkan produk (bukan layar "Data toko tidak bisa dimuat").
- [ ] Buat transaksi uji sebagai **kasir** (tanpa login) > nota muncul dengan nomor `INV-yy001`.
- [ ] Login **Owner**, tab **Penjualan** menampilkan transaksi uji. Hapus transaksi uji itu.
- [ ] Coba dari **perangkat lain / browser lain**: data harga sama.
- [ ] Kata sandi salah 5 kali > login terkunci 30 detik.
- [ ] Authentication > "Allow new users to sign up" **mati**.
- [ ] Tabel `owners` hanya berisi akun Owner Anda.
- [ ] **Unduh Cadangan** pertama sudah disimpan di tempat aman.

## Keamanan dan batasan (baca)

- **Kasir dikendalikan perangkat terdaftar + PIN.** Token perangkat disimpan di browser perangkat
  itu (di database hanya hash). Ia pengenal, bukan kunci yang terikat perangkat keras: isi browser
  yang disalin bisa dipakai, karena itu setiap transaksi tetap butuh PIN dan Owner bisa mencabut
  perangkat kapan saja. Nama kasir pada transaksi berasal dari akun yang PIN-nya benar; satu PIN
  untuk satu orang, jangan dibagi. PIN disimpan sebagai hash bcrypt; PIN 4-6 digit pendek, jadi
  kunci 5 menit setelah 5 kali salah menjadi pengamannya.
- Pembatasan 20 transaksi/menit berlaku untuk seluruh toko. Perangkat terdaftar yang rusak/dicuri
  bisa menghabiskannya sampai dicabut.
- **Harga tidak dihitung ulang di server.** Server memeriksa bentuk dan konsistensi data
  (status, DP, total ≥ 0), tetapi menerima harga yang dikirim aplikasi. Pembuatan transaksi palsu
  dengan harga ganjil secara teknis mungkin oleh orang yang paham; keamanan **data** tetap terjaga.
- Sesi login Owner disimpan di `sessionStorage`: otomatis keluar saat tab/browser ditutup.
- **Proyek Supabase gratis dijeda** setelah ±7 hari tanpa aktivitas (dapat dipulihkan lewat tombol
  *Resume project* di dashboard, menurut dokumentasi Supabase hingga 1 tahun). Untuk toko yang
  dipakai harian ini jarang terjadi, tetapi jangan biarkan toko tutup berminggu-minggu tanpa
  membuka aplikasi. Saya tidak dapat memastikan dari dokumentasi apakah paket gratis memberi
  backup harian otomatis; **jangan mengandalkannya**, dan biasakan **Unduh Cadangan** rutin
  (mis. tiap akhir hari/minggu).
- Mengganti kata sandi: Panel Owner > Pengaturan > Ganti Kata Sandi (memakai Supabase Auth).
  Lupa kata sandi: Supabase > Authentication > Users > pilih akun > *Send password recovery*
  atau atur ulang langsung.

## Pemecahan masalah

| Gejala | Penyebab / solusi |
|---|---|
| Layar "Data toko tidak bisa dimuat… seed.sql" | `supabase/seed.sql` belum dijalankan (A2 langkah 3). |
| Layar galat lain saat memuat | URL/kunci salah di Vercel, atau proyek Supabase sedang dijeda. Cek, lalu **Redeploy**. |
| Aplikasi memakai data lokal, bukan database | Salah satu dari 3 variabel kosong/salah ketik, atau lupa Redeploy setelah menambahkannya. |
| Login Owner selalu "Kata sandi salah" | Email di `NEXT_PUBLIC_OWNER_EMAIL` tidak sama dengan akun di Auth, atau kata sandi salah. |
| Login benar tetapi tetap ditolak | Akun belum didaftarkan di tabel `owners` (A3 langkah 4). |
| Kasir gagal menyimpan: pesan dari server | Isian tidak lolos aturan (mis. DP harus > 0 dan < total). Perbaiki isian. |
| Riwayat kosong padahal ada transaksi | Anda belum login sebagai Owner (kasir memang tidak bisa membaca riwayat). |
| Perubahan variabel lingkungan tidak berlaku | Perlu **Redeploy**; nilai `NEXT_PUBLIC_*` ditanam saat build. |

## Pasang sebagai aplikasi (PWA)

Setelah situs berjalan lewat HTTPS (Vercel otomatis HTTPS), aplikasi bisa dipasang:

- **Laptop (Chrome / Edge):** klik tombol **Pasang** di header, atau ikon pasang di ujung kanan kolom alamat.
- **Android (Chrome):** menu ⋮ > **Instal aplikasi** / **Tambahkan ke layar utama**, atau tombol **Pasang** di header.
- **iPhone/iPad (Safari):** tombol Bagikan > **Tambah ke Layar Utama** (tombol Pasang tidak tersedia di Safari).

Catatan: data toko ada di Supabase, jadi saat tidak ada internet aplikasi hanya menampilkan layar
"Tidak ada koneksi" atau salinan terakhir halaman; harga dan transaksi tidak bisa dimuat/disimpan.
Permintaan ke Supabase tidak pernah disimpan di cache perangkat. Setelah update, tutup lalu buka lagi
aplikasi agar versi terbaru dipakai.

## Pengaturan keamanan yang disarankan

Di Supabase Dashboard > **Authentication**:
- **Sign In / Providers**: matikan **Allow new users to sign up**.
- **Password**: naikkan *Minimum password length* menjadi 10 atau lebih; aktifkan *Leaked password
  protection* bila tersedia di paket Anda. Pakai kata sandi Owner yang panjang dan unik.

Catatan: aplikasi mengirim header keamanan (CSP, anti-iframe, dll). CSP mengizinkan koneksi hanya ke
situs sendiri dan alamat Supabase dari `NEXT_PUBLIC_SUPABASE_URL` **saat build**, jadi bila alamat
Supabase diganti, lakukan Redeploy.

Batas yang masih ada: kasir tanpa login berarti harga satuan dihitung di browser. Server memastikan
angkanya konsisten dan membatasi laju, tetapi tidak bisa menjamin harga satuan sama dengan daftar harga
Owner. Bila toko memerlukan kontrol penuh (mis. banyak kasir), minta fitur login kasir.
