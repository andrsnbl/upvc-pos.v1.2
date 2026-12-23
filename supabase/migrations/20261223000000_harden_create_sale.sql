-- Pengerasan create_sale() (fungsi yang boleh dipanggil kasir tanpa login).
-- Jalankan di SQL Editor setelah migrasi sebelumnya. Aman diulang.
--
-- Menambah:
--   1. Batas ukuran data item (maks 100 KB per transaksi) -> mencegah baris raksasa.
--   2. Batas laju: maks 20 transaksi/menit dan 300/jam untuk seluruh toko -> mencegah banjir transaksi palsu.
--   3. Pemeriksaan konsistensi harga: tiap item (harga satuan x jumlah = subtotal) dan
--      jumlah semua subtotal harus sama dengan total tagihan. Total tidak bisa lagi diisi sembarang.
--      (Harga satuan itu sendiri masih dihitung di browser kasir; lihat catatan di DEPLOY-VERCEL.md.)
--   4. Batas ukuran yang sama sebagai CHECK pada kolom sales.items.

alter table public.sales drop constraint if exists sales_items_size_check;
alter table public.sales add constraint sales_items_size_check
  check (octet_length(items::text) <= 100000);

create or replace function public.create_sale(
  p_customer_name  text,
  p_customer_phone text,
  p_status         text,
  p_grand_total    numeric,
  p_dp_paid        numeric,
  p_items          jsonb,
  p_date_label     text default null
)
returns table (sale_id text, sale_created_at timestamptz, sale_date_label text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name    text := btrim(coalesce(p_customer_name, ''));
  v_phone   text := coalesce(nullif(btrim(coalesce(p_customer_phone, '')), ''), '-');
  v_label   text := nullif(btrim(coalesce(p_date_label, '')), '');
  v_yy      text := to_char(now() at time zone 'Asia/Jakarta', 'YY');
  v_seq     int;
  v_id      text;
  v_created timestamptz;
  v_item    jsonb;
  v_sum     numeric := 0;
  v_key     text;
begin
  if v_name = '' or length(v_name) > 200 then
    raise exception 'Nama pelanggan wajib diisi (maks 200 karakter)' using errcode = '22023';
  end if;
  if length(v_phone) > 40 then
    raise exception 'No. telepon terlalu panjang' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('Penawaran', 'DP', 'Lunas') then
    raise exception 'Status tidak valid' using errcode = '22023';
  end if;
  if p_grand_total is null or p_grand_total < 0 or p_grand_total > 1e13 then
    raise exception 'Total tidak valid' using errcode = '22023';
  end if;
  if p_dp_paid is null or p_dp_paid < 0 or p_dp_paid > p_grand_total then
    raise exception 'Nominal pembayaran tidak valid' using errcode = '22023';
  end if;
  if p_status = 'Lunas' and p_dp_paid <> p_grand_total then
    raise exception 'Transaksi Lunas harus dibayar penuh' using errcode = '22023';
  end if;
  if p_status = 'Penawaran' and p_dp_paid <> 0 then
    raise exception 'Penawaran belum ada pembayaran' using errcode = '22023';
  end if;
  if p_status = 'DP' and (p_dp_paid <= 0 or p_dp_paid >= p_grand_total) then
    raise exception 'DP harus lebih dari 0 dan kurang dari total' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 200 then
    raise exception 'Item transaksi tidak valid' using errcode = '22023';
  end if;
  if octet_length(p_items::text) > 100000 then
    raise exception 'Data item terlalu besar' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Item transaksi tidak valid' using errcode = '22023';
    end if;
    foreach v_key in array array['qty', 'unitPrice', 'subtotal', 'widthCm', 'heightCm', 'billedArea'] loop
      if jsonb_typeof(v_item->v_key) is distinct from 'number' or (v_item->>v_key)::numeric < 0
         or (v_item->>v_key)::numeric > 1e13 then
        raise exception 'Item transaksi tidak valid (%)', v_key using errcode = '22023';
      end if;
    end loop;
    foreach v_key in array array['productName', 'colorName', 'glassName', 'addonsSummary'] loop
      if jsonb_typeof(v_item->v_key) is distinct from 'string' or length(v_item->>v_key) > 500 then
        raise exception 'Item transaksi tidak valid (%)', v_key using errcode = '22023';
      end if;
    end loop;
    if (v_item->>'qty')::numeric < 1 or (v_item->>'qty')::numeric <> trunc((v_item->>'qty')::numeric) then
      raise exception 'Jumlah unit harus bilangan bulat minimal 1' using errcode = '22023';
    end if;
    if abs((v_item->>'unitPrice')::numeric * (v_item->>'qty')::numeric - (v_item->>'subtotal')::numeric) > 1 then
      raise exception 'Subtotal item tidak sesuai harga x jumlah' using errcode = '22023';
    end if;
    v_sum := v_sum + (v_item->>'subtotal')::numeric;
  end loop;
  if abs(v_sum - p_grand_total) > 1 then
    raise exception 'Total tagihan tidak sesuai jumlah item' using errcode = '22023';
  end if;

  if v_label is not null and length(v_label) > 40 then
    v_label := null;
  end if;

  -- Serialisasi pembuatan nomor nota agar dua kasir tidak mendapat nomor sama
  perform pg_advisory_xact_lock(hashtext('pos_invoice_seq'));

  -- Batas laju (seluruh toko). Toko sungguhan jauh di bawah angka ini.
  if (select count(*) from public.sales where created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.sales where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Terlalu banyak transaksi dalam waktu singkat. Coba lagi sebentar.' using errcode = '54000';
  end if;

  select coalesce(max(substr(s.id, 7)::int), 0) + 1
    into v_seq
    from public.sales s
   where s.id ~ ('^INV-' || v_yy || '[0-9]{3,9}$');

  v_id := 'INV-' || v_yy || lpad(v_seq::text, 3, '0');

  insert into public.sales (id, date_label, customer_name, customer_phone, status, grand_total, dp_paid, items)
  values (v_id, v_label, v_name, v_phone, p_status, p_grand_total, p_dp_paid, p_items)
  returning sales.created_at into v_created;

  return query select v_id, v_created, v_label;
end;
$$;
revoke all on function public.create_sale(text, text, text, numeric, numeric, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_sale(text, text, text, numeric, numeric, jsonb, text) to anon, authenticated;
