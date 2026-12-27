-- Akses kasir terkontrol: perangkat terdaftar + PIN per kasir + pencatatan pembuat transaksi.
-- Jalankan di SQL Editor setelah migrasi sebelumnya. Aman diulang.
--
-- Model baru:
--   * Kasir TIDAK lagi bisa membaca tabel master atau memanggil create_sale() secara anonim.
--   * Perangkat kasir didaftarkan sekali dengan kode sekali pakai yang dibuat Owner
--     (berlaku 10 menit). Perangkat mendapat token acak; di database hanya hash-nya.
--   * Setiap transaksi disimpan lewat create_sale_device(): server memeriksa token perangkat
--     (aktif?) dan PIN kasir (hash bcrypt, terkunci 5 menit setelah 5 PIN salah),
--     lalu mencatat nama kasir & perangkat pada transaksi.
--   * Owner (login Supabase Auth) mengelola kasir & perangkat lewat fungsi owner_*.
--
-- Catatan penting: aplikasi versi lama memanggil create_sale()/membaca tabel secara anonim.
-- Setelah migrasi ini, deploy aplikasi versi baru (kode di repo ini) agar kasir bisa bekerja.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tabel (hanya diakses lewat fungsi SECURITY DEFINER)
-- ---------------------------------------------------------------------------
create table if not exists public.cashiers (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(btrim(name)) between 1 and 60),
  pin_hash        text not null,
  active          boolean not null default true,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);
create unique index if not exists cashiers_active_name_idx
  on public.cashiers (lower(btrim(name))) where active;

create table if not exists public.devices (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) between 1 and 60),
  token_hash   text not null unique,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);

create table if not exists public.enroll_codes (
  code_hash  text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);

create table if not exists public.auth_attempts (
  kind text not null,
  at   timestamptz not null default now()
);
create index if not exists auth_attempts_idx on public.auth_attempts (kind, at desc);

alter table public.cashiers      enable row level security;
alter table public.devices       enable row level security;
alter table public.enroll_codes  enable row level security;
alter table public.auth_attempts enable row level security;
revoke all on public.cashiers, public.devices, public.enroll_codes, public.auth_attempts from anon, authenticated;

alter table public.sales add column if not exists cashier_id   uuid references public.cashiers (id) on delete set null;
alter table public.sales add column if not exists cashier_name text;
alter table public.sales add column if not exists device_id    uuid references public.devices (id) on delete set null;
alter table public.sales add column if not exists device_name  text;
alter table public.sales drop constraint if exists sales_cashier_name_check;
alter table public.sales add constraint sales_cashier_name_check
  check (cashier_name is null or length(cashier_name) <= 60);
alter table public.sales drop constraint if exists sales_device_name_check;
alter table public.sales add constraint sales_device_name_check
  check (device_name is null or length(device_name) <= 60);

-- ---------------------------------------------------------------------------
-- Tutup akses anonim ke master data & pengaturan (hanya Owner / perangkat terdaftar)
-- ---------------------------------------------------------------------------
revoke select on public.settings, public.products, public.colors, public.glass, public.addons from anon;
do $$
declare t text;
begin
  foreach t in array array['settings', 'products', 'colors', 'glass', 'addons'] loop
    execute format('drop policy if exists "baca semua" on public.%I', t);
    execute format('drop policy if exists "owner baca" on public.%I', t);
    execute format('create policy "owner baca" on public.%I for select to authenticated using ((select public.is_owner()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Fungsi internal (tidak bisa dipanggil klien)
-- ---------------------------------------------------------------------------
create or replace function public._device_from_token(p_token text)
returns public.devices
language plpgsql
security definer
set search_path = public, extensions
as $$
declare d public.devices;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Perangkat belum terdaftar' using errcode = '28000';
  end if;
  select * into d from public.devices
   where token_hash = encode(digest(p_token, 'sha256'), 'hex') and active;
  if not found then
    raise exception 'Perangkat tidak terdaftar atau aksesnya sudah dicabut' using errcode = '28000';
  end if;
  if d.last_seen_at is null or d.last_seen_at < now() - interval '1 minute' then
    update public.devices set last_seen_at = now() where id = d.id;
  end if;
  return d;
end;
$$;
revoke all on function public._device_from_token(text) from public, anon, authenticated;

-- Inti pembuatan transaksi: validasi isi, batas laju toko, nomor nota, simpan.
create or replace function public._create_sale_core(
  p_customer_name  text,
  p_customer_phone text,
  p_status         text,
  p_grand_total    numeric,
  p_dp_paid        numeric,
  p_items          jsonb,
  p_date_label     text,
  p_cashier_id     uuid,
  p_cashier_name   text,
  p_device_id      uuid,
  p_device_name    text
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

  perform pg_advisory_xact_lock(hashtext('pos_invoice_seq'));

  if (select count(*) from public.sales where created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.sales where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Terlalu banyak transaksi dalam waktu singkat. Coba lagi sebentar.' using errcode = '54000';
  end if;

  select coalesce(max(substr(s.id, 7)::int), 0) + 1
    into v_seq
    from public.sales s
   where s.id ~ ('^INV-' || v_yy || '[0-9]{3,9}$');

  v_id := 'INV-' || v_yy || lpad(v_seq::text, 3, '0');

  insert into public.sales (id, date_label, customer_name, customer_phone, status, grand_total, dp_paid, items,
                            cashier_id, cashier_name, device_id, device_name)
  values (v_id, v_label, v_name, v_phone, p_status, p_grand_total, p_dp_paid, p_items,
          p_cashier_id, p_cashier_name, p_device_id, p_device_name)
  returning sales.created_at into v_created;

  return query select v_id, v_created, v_label;
end;
$$;
revoke all on function public._create_sale_core(text, text, text, numeric, numeric, jsonb, text, uuid, text, uuid, text)
  from public, anon, authenticated;

-- Versi lama (anonim) dicabut.
drop function if exists public.create_sale(text, text, text, numeric, numeric, jsonb, text);

-- ---------------------------------------------------------------------------
-- Fungsi untuk perangkat kasir (dipanggil tanpa login, tetapi wajib token perangkat)
-- ---------------------------------------------------------------------------

-- Pendaftaran perangkat dengan kode dari Owner. Kegagalan DIKEMBALIKAN (bukan raise)
-- agar pencatatan percobaan salah tidak ikut dibatalkan.
create or replace function public.enroll_device(p_code text, p_name text)
returns table (ok boolean, message text, token text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_code  text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hash  text;
  v_token text;
  v_found boolean;
begin
  if v_name = '' or length(v_name) > 60 then
    return query select false, 'Nama perangkat wajib diisi (maks 60 karakter).', null::text;
    return;
  end if;
  delete from public.auth_attempts where at < now() - interval '1 day';
  if (select count(*) from public.auth_attempts where kind = 'enroll' and at > now() - interval '10 minutes') >= 10 then
    return query select false, 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.', null::text;
    return;
  end if;

  v_hash := encode(digest(v_code, 'sha256'), 'hex');
  update public.enroll_codes set used_at = now()
   where code_hash = v_hash and used_at is null and expires_at > now()
  returning true into v_found;

  if v_found is not true then
    insert into public.auth_attempts (kind) values ('enroll');
    return query select false, 'Kode salah atau sudah kedaluwarsa. Minta kode baru ke Owner.', null::text;
    return;
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.devices (name, token_hash) values (v_name, encode(digest(v_token, 'sha256'), 'hex'));
  return query select true, 'ok', v_token;
end;
$$;
revoke all on function public.enroll_device(text, text) from public, anon, authenticated;
grant execute on function public.enroll_device(text, text) to anon, authenticated;

-- Data awal kasir: master data, pengaturan, daftar kasir aktif.
create or replace function public.kasir_bootstrap(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare d public.devices;
begin
  d := public._device_from_token(p_token);
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.settings s where s.id = 1),
    'products', coalesce((select jsonb_agg(to_jsonb(p) - 'sort_order' order by p.sort_order) from public.products p), '[]'::jsonb),
    'colors',   coalesce((select jsonb_agg(to_jsonb(c) - 'sort_order' order by c.sort_order) from public.colors c), '[]'::jsonb),
    'glass',    coalesce((select jsonb_agg(to_jsonb(g) - 'sort_order' order by g.sort_order) from public.glass g), '[]'::jsonb),
    'addons',   coalesce((select jsonb_agg(to_jsonb(a) - 'sort_order' order by a.sort_order) from public.addons a), '[]'::jsonb),
    'cashiers', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by lower(k.name))
                            from public.cashiers k where k.active), '[]'::jsonb),
    'device',   jsonb_build_object('id', d.id, 'name', d.name)
  );
end;
$$;
revoke all on function public.kasir_bootstrap(text) from public, anon, authenticated;
grant execute on function public.kasir_bootstrap(text) to anon, authenticated;

-- Simpan transaksi: perangkat terdaftar + kasir + PIN. Salah PIN dikembalikan sebagai ok=false.
create or replace function public.create_sale_device(
  p_token          text,
  p_cashier_id     uuid,
  p_pin            text,
  p_customer_name  text,
  p_customer_phone text,
  p_status         text,
  p_grand_total    numeric,
  p_dp_paid        numeric,
  p_items          jsonb,
  p_date_label     text default null
)
returns table (ok boolean, message text, sale_id text, sale_created_at timestamptz,
               sale_date_label text, cashier_name text, device_name text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.devices;
  c public.cashiers;
  r record;
begin
  d := public._device_from_token(p_token);

  select * into c from public.cashiers where id = p_cashier_id and active for update;
  if not found then
    return query select false, 'Kasir tidak ditemukan atau sudah dinonaktifkan.', null::text, null::timestamptz, null::text, null::text, null::text;
    return;
  end if;
  if c.locked_until is not null and c.locked_until > now() then
    return query select false,
      'PIN terkunci sementara. Coba lagi dalam ' || greatest(1, ceil(extract(epoch from (c.locked_until - now())) / 60)::int) || ' menit.',
      null::text, null::timestamptz, null::text, null::text, null::text;
    return;
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' or crypt(p_pin, c.pin_hash) <> c.pin_hash then
    if c.failed_attempts + 1 >= 5 then
      update public.cashiers set failed_attempts = 0, locked_until = now() + interval '5 minutes' where id = c.id;
      return query select false, 'PIN salah 5 kali. PIN dikunci 5 menit.', null::text, null::timestamptz, null::text, null::text, null::text;
    else
      update public.cashiers set failed_attempts = failed_attempts + 1 where id = c.id;
      return query select false, 'PIN salah. Sisa percobaan: ' || (4 - c.failed_attempts), null::text, null::timestamptz, null::text, null::text, null::text;
    end if;
    return;
  end if;
  if c.failed_attempts <> 0 or c.locked_until is not null then
    update public.cashiers set failed_attempts = 0, locked_until = null where id = c.id;
  end if;

  select * into r from public._create_sale_core(
    p_customer_name, p_customer_phone, p_status, p_grand_total, p_dp_paid, p_items, p_date_label,
    c.id, c.name, d.id, d.name);

  return query select true, 'ok', r.sale_id, r.sale_created_at, r.sale_date_label, c.name, d.name;
end;
$$;
revoke all on function public.create_sale_device(text, uuid, text, text, text, text, numeric, numeric, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.create_sale_device(text, uuid, text, text, text, text, numeric, numeric, jsonb, text)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fungsi Owner
-- ---------------------------------------------------------------------------
create or replace function public.owner_create_enroll_code()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := gen_random_bytes(8);
  v_raw   text := '';
  v_exp   timestamptz := now() + interval '10 minutes';
  i int;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang boleh membuat kode' using errcode = '42501';
  end if;
  for i in 0..7 loop
    v_raw := v_raw || substr(v_alpha, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  delete from public.enroll_codes ec where ec.expires_at < now() - interval '1 day';
  insert into public.enroll_codes (code_hash, expires_at) values (encode(digest(v_raw, 'sha256'), 'hex'), v_exp);
  return query select substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4), v_exp;
end;
$$;
revoke all on function public.owner_create_enroll_code() from public, anon, authenticated;
grant execute on function public.owner_create_enroll_code() to authenticated;

-- Owner mendaftarkan perangkat yang sedang dipakainya tanpa kode.
create or replace function public.owner_register_device(p_name text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_token text;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang boleh mendaftarkan perangkat' using errcode = '42501';
  end if;
  if v_name = '' or length(v_name) > 60 then
    raise exception 'Nama perangkat wajib diisi (maks 60 karakter)' using errcode = '22023';
  end if;
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.devices (name, token_hash) values (v_name, encode(digest(v_token, 'sha256'), 'hex'));
  return v_token;
end;
$$;
revoke all on function public.owner_register_device(text) from public, anon, authenticated;
grant execute on function public.owner_register_device(text) to authenticated;

create or replace function public.owner_list_cashiers()
returns table (id uuid, name text, active boolean, locked boolean, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Hanya owner' using errcode = '42501';
  end if;
  return query
    select k.id, k.name, k.active, coalesce(k.locked_until > now(), false), k.created_at
      from public.cashiers k order by k.active desc, lower(k.name);
end;
$$;
revoke all on function public.owner_list_cashiers() from public, anon, authenticated;
grant execute on function public.owner_list_cashiers() to authenticated;

create or replace function public.owner_save_cashier(p_id uuid, p_name text, p_pin text, p_active boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_pin  text := nullif(btrim(coalesce(p_pin, '')), '');
  v_id   uuid;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner' using errcode = '42501';
  end if;
  if v_name = '' or length(v_name) > 60 then
    raise exception 'Nama kasir wajib diisi (maks 60 karakter)' using errcode = '22023';
  end if;
  if v_pin is not null and v_pin !~ '^[0-9]{4,6}$' then
    raise exception 'PIN harus 4 sampai 6 digit angka' using errcode = '22023';
  end if;
  begin
    if p_id is null then
      if v_pin is null then
        raise exception 'PIN wajib diisi untuk kasir baru' using errcode = '22023';
      end if;
      insert into public.cashiers (name, pin_hash, active)
      values (v_name, crypt(v_pin, gen_salt('bf', 8)), coalesce(p_active, true))
      returning id into v_id;
    else
      update public.cashiers
         set name = v_name,
             active = coalesce(p_active, active),
             pin_hash = case when v_pin is null then pin_hash else crypt(v_pin, gen_salt('bf', 8)) end,
             failed_attempts = case when v_pin is null then failed_attempts else 0 end,
             locked_until = case when v_pin is null then locked_until else null end
       where id = p_id
      returning id into v_id;
      if v_id is null then
        raise exception 'Kasir tidak ditemukan' using errcode = '22023';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'Nama kasir aktif sudah dipakai' using errcode = '22023';
  end;
  return v_id;
end;
$$;
revoke all on function public.owner_save_cashier(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.owner_save_cashier(uuid, text, text, boolean) to authenticated;

create or replace function public.owner_list_devices()
returns table (id uuid, name text, active boolean, created_at timestamptz, last_seen_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Hanya owner' using errcode = '42501';
  end if;
  return query
    select d.id, d.name, d.active, d.created_at, d.last_seen_at
      from public.devices d order by d.active desc, d.created_at desc;
end;
$$;
revoke all on function public.owner_list_devices() from public, anon, authenticated;
grant execute on function public.owner_list_devices() to authenticated;

create or replace function public.owner_set_device_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Hanya owner' using errcode = '42501';
  end if;
  update public.devices set active = coalesce(p_active, false) where id = p_id;
end;
$$;
revoke all on function public.owner_set_device_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.owner_set_device_active(uuid, boolean) to authenticated;

create or replace function public.owner_delete_device(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Hanya owner' using errcode = '42501';
  end if;
  delete from public.devices where id = p_id;
end;
$$;
revoke all on function public.owner_delete_device(uuid) from public, anon, authenticated;
grant execute on function public.owner_delete_device(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- replace_all_data: ikut memulihkan nama kasir & perangkat pada transaksi
-- (id kasir/perangkat tidak ikut karena tabelnya tidak termasuk cadangan).
-- ---------------------------------------------------------------------------
create or replace function public.replace_all_data(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang boleh mengganti data' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Format data tidak valid' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_data->'products', '[]'::jsonb)) = 0
     or jsonb_array_length(coalesce(p_data->'colors', '[]'::jsonb)) = 0
     or jsonb_array_length(coalesce(p_data->'glass', '[]'::jsonb)) = 0 then
    raise exception 'Data harus memuat minimal 1 produk, 1 warna, dan 1 kaca' using errcode = '22023';
  end if;

  delete from public.sales    where true;
  delete from public.products where true;
  delete from public.colors   where true;
  delete from public.glass    where true;
  delete from public.addons   where true;

  insert into public.settings (id, store_name, min_area_sqm, store_address, store_phone, logo)
  values (
    1,
    p_data->'settings'->>'storeName',
    (p_data->'settings'->>'minAreaSqm')::numeric,
    coalesce(p_data->'settings'->>'storeAddress', ''),
    coalesce(p_data->'settings'->>'storePhone', ''),
    nullif(p_data->'settings'->>'logo', '')
  )
  on conflict (id) do update
     set store_name = excluded.store_name,
         min_area_sqm = excluded.min_area_sqm,
         store_address = excluded.store_address,
         store_phone = excluded.store_phone,
         logo = excluded.logo;

  insert into public.products (id, name, category, type, leaves, price_per_sqm, description)
  select e.v->>'id', e.v->>'name', e.v->>'category', e.v->>'type',
         coalesce((e.v->>'leaves')::int, 0),
         (e.v->>'pricePerSqm')::numeric,
         coalesce(e.v->>'desc', '')
    from jsonb_array_elements(p_data->'products') with ordinality as e(v, ord)
   order by e.ord;

  insert into public.colors (id, name, hex, extra_per_sqm)
  select e.v->>'id', e.v->>'name', e.v->>'hex', coalesce((e.v->>'extraPerSqm')::numeric, 0)
    from jsonb_array_elements(p_data->'colors') with ordinality as e(v, ord)
   order by e.ord;

  insert into public.glass (id, name, price_per_sqm)
  select e.v->>'id', e.v->>'name', coalesce((e.v->>'pricePerSqm')::numeric, 0)
    from jsonb_array_elements(p_data->'glass') with ordinality as e(v, ord)
   order by e.ord;

  insert into public.addons (id, name, unit, price)
  select e.v->>'id', e.v->>'name',
         coalesce(nullif(btrim(e.v->>'unit'), ''), 'set'),
         coalesce((e.v->>'price')::numeric, 0)
    from jsonb_array_elements(coalesce(p_data->'addons', '[]'::jsonb)) with ordinality as e(v, ord)
   order by e.ord;

  insert into public.sales (id, created_at, date_label, customer_name, customer_phone, status, grand_total, dp_paid, items,
                            cashier_name, device_name)
  select e.v->>'id',
         coalesce((e.v->>'createdAt')::timestamptz, now()),
         e.v->>'date',
         e.v->>'customerName',
         coalesce(nullif(btrim(e.v->>'customerPhone'), ''), '-'),
         e.v->>'status',
         (e.v->>'grandTotal')::numeric,
         coalesce((e.v->>'dpPaid')::numeric, 0),
         coalesce(e.v->'items', '[]'::jsonb),
         nullif(left(btrim(coalesce(e.v->>'cashierName', '')), 60), ''),
         nullif(left(btrim(coalesce(e.v->>'deviceName', '')), 60), '')
    from jsonb_array_elements(coalesce(p_data->'sales', '[]'::jsonb)) with ordinality as e(v, ord)
   order by e.ord;
end;
$$;
revoke all on function public.replace_all_data(jsonb) from public, anon, authenticated;
grant execute on function public.replace_all_data(jsonb) to authenticated;
