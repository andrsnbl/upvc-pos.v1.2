# Panduan Deploy ke VPS — uPVC Master POS

Panduan ini untuk Ubuntu 22.04/24.04 dengan Nginx. Ganti `pos.domainanda.com`,
`IP_VPS`, dan `deploy` sesuai milik Anda.

## 0. Baca dulu: dua hal yang menentukan

1. **Data tersimpan di browser, bukan di VPS.** Aplikasi memakai `localStorage`,
   jadi setiap perangkat/browser punya data sendiri. VPS hanya menyajikan
   aplikasinya.
   - Satu perangkat kasir: tidak masalah.
   - Kasir di PC dan Owner di HP harus melihat data yang sama: perlu database
     (misalnya Supabase) dan perubahan kode, VPS saja tidak cukup.
2. **Wajib HTTPS dengan domain.** Di HTTP biasa, `crypto.subtle` tidak tersedia
   dan hash kata sandi Owner turun ke algoritma cadangan yang lemah. Data juga
   terikat ke alamat situs (origin): berganti domain/subdomain berarti data
   tampak kosong. **Unduh cadangan sebelum memindahkan atau mengganti domain**
   (Owner → Pengaturan → Unduh Cadangan, lalu Pulihkan di alamat baru).

## 1. Pilih mode deploy

| | A. Situs statis (disarankan) | B. Server Node |
|---|---|---|
| Proses di VPS | hanya Nginx | Nginx + proses Node |
| RAM minimum | 512 MB | 1 GB (+ swap untuk build) |
| Cocok untuk | aplikasi sekarang (murni sisi klien) | jika nanti ada API/SSR |
| Perawatan | sangat ringan | perlu systemd, update Node |

Aplikasi saat ini tidak punya API route, middleware, atau SSR, sehingga mode A
cukup. Build `output: "export"` sudah diuji berhasil (hasil ±800 KB).

## 2. Persiapan VPS (sekali saja)

```bash
# sebagai root, buat user non-root
adduser deploy && usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh

# nonaktifkan login root & password SSH (edit /etc/ssh/sshd_config)
#   PermitRootLogin no
#   PasswordAuthentication no
systemctl restart ssh

# firewall: hanya SSH, HTTP, HTTPS
ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable

# paket
apt update && apt install -y nginx certbot python3-certbot-nginx apache2-utils unattended-upgrades
```

Arahkan **A record** domain ke IP VPS sebelum langkah HTTPS.

## 3A. Mode A — situs statis

### Build (di komputer Anda)

Tambahkan satu baris di `next.config.mjs`:

```js
const nextConfig = {
  reactStrictMode: true,
  output: "export",
};
```

```bash
npm ci
npm run build          # hasil ada di folder out/
```

### Upload

```bash
# sekali: siapkan folder tujuan di VPS
ssh deploy@IP_VPS "sudo mkdir -p /var/www/upvc-pos && sudo chown deploy:deploy /var/www/upvc-pos"

rsync -avz --delete out/ deploy@IP_VPS:/var/www/upvc-pos/
```

### Nginx

Buat `/etc/nginx/sites-available/upvc-pos`:

```nginx
server {
    listen 80;
    server_name pos.domainanda.com;

    root /var/www/upvc-pos;
    index index.html;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    # Berkas hasil build punya hash di namanya, aman di-cache lama
    location /_next/static/ {
        expires 1y;
        access_log off;
    }

    location / {
        expires -1;                      # selalu cek versi terbaru
        try_files $uri $uri.html $uri/ =404;
    }

    error_page 404 /404.html;
}
```

```bash
sudo ln -s /etc/nginx/sites-available/upvc-pos /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

## 3B. Mode B — server Node

Hanya jika Anda butuh fitur server. Perlu Node.js LTS (≥ 20.9).

```bash
# di VPS, di /srv/upvc-pos (clone repo atau rsync)
npm ci && npm run build
```

`/etc/systemd/system/upvc-pos.service`:

```ini
[Unit]
Description=uPVC Master POS
After=network.target

[Service]
User=deploy
WorkingDirectory=/srv/upvc-pos
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm start -- -p 3000 -H 127.0.0.1
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now upvc-pos
```

Di Nginx, ganti blok `root`/`location /` dengan:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## 4. HTTPS (Let's Encrypt)

```bash
sudo certbot --nginx -d pos.domainanda.com
sudo certbot renew --dry-run      # pastikan perpanjangan otomatis berjalan
```

Setelah ini buka `https://pos.domainanda.com`. Certbot otomatis menambahkan
pengalihan HTTP → HTTPS.

## 5. Lapisan keamanan tambahan (disarankan)

Login Owner bersifat sisi klien dan masih bisa dilewati lewat console browser.
Beri pagar di level server supaya situs tidak terbuka untuk umum.

**Opsi 1 — kata sandi Nginx** (di dalam blok `server`):

```bash
sudo htpasswd -c /etc/nginx/.htpasswd kasir
```

```nginx
auth_basic "uPVC POS";
auth_basic_user_file /etc/nginx/.htpasswd;
```

**Opsi 2 — batasi IP toko** (jika IP tetap):

```nginx
allow 203.0.113.10;   # ganti dengan IP toko
deny all;
```

## 6. Update versi baru

Mode A:

```bash
git pull && npm ci && npm run build
rsync -avz --delete out/ deploy@IP_VPS:/var/www/upvc-pos/
```

Mode B:

```bash
git pull && npm ci && npm run build && sudo systemctl restart upvc-pos
```

Data di browser pengguna tidak terhapus oleh update selama alamat situs sama.

## 7. Cadangan

- Unduh cadangan dari aplikasi secara rutin (akhir hari / sebelum update):
  **Owner → Pengaturan → Data & Cadangan → Unduh Cadangan (JSON)**.
- Simpan berkasnya di luar komputer kasir (flash disk / cloud pribadi).
- Pemulihan: **Pulihkan dari Cadangan…** di alamat situs yang sama atau baru.
- Cadangan tidak memuat kata sandi Owner; buat ulang kata sandi di
  perangkat baru.

## 8. Pemecahan masalah

| Gejala | Penyebab umum |
|---|---|
| Halaman putih / 404 untuk berkas `_next/...` | folder `out/` belum ter-upload utuh; ulangi `rsync` |
| 502 Bad Gateway (mode B) | proses Node mati: `sudo systemctl status upvc-pos` dan `journalctl -u upvc-pos -n 50` |
| Data kosong setelah ganti domain | `localStorage` terikat origin; pulihkan dari cadangan |
| Tombol salin WA tidak bekerja | akses lewat HTTP; gunakan HTTPS |
| `npm run build` kehabisan memori (mode B) | tambah swap: `fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`, atau build di komputer sendiri |
| Perubahan tidak tampil | cache browser; muat ulang keras (Ctrl+Shift+R) |

## 9. Daftar periksa sebelum dipakai

- [ ] A record domain mengarah ke VPS
- [ ] HTTPS aktif dan perpanjangan otomatis lulus uji
- [ ] Firewall hanya membuka 22, 80, 443
- [ ] Login root dan password SSH dinonaktifkan
- [ ] `auth_basic` atau pembatasan IP terpasang
- [ ] Kata sandi Owner dibuat di perangkat kasir
- [ ] Data contoh dikosongkan/diganti data toko yang asli
- [ ] Satu kali unduh–pulihkan cadangan diuji berhasil
