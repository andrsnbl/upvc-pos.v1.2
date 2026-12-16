-- Logo toko: kolom settings.logo (data URL gambar kecil, dibuat di browser Owner).
-- Jalankan di SQL Editor setelah 20261214000000_init_pos.sql. Aman diulang.
--
-- Catatan: kolom settings dapat dibaca kasir (agar logo tampil di header & nota);
-- hanya Owner yang boleh mengubahnya (kebijakan RLS yang sudah ada).

alter table public.settings add column if not exists logo text;
alter table public.settings drop constraint if exists settings_logo_check;
alter table public.settings add constraint settings_logo_check
  check (logo is null or (length(logo) <= 250000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$'));

-- replace_all_data diperbarui agar ikut memulihkan/mengimpor logo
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

  -- "where true": tetap lolos pengaman DELETE tanpa WHERE milik PostgREST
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

  insert into public.sales (id, created_at, date_label, customer_name, customer_phone, status, grand_total, dp_paid, items)
  select e.v->>'id',
         coalesce((e.v->>'createdAt')::timestamptz, now()),
         e.v->>'date',
         e.v->>'customerName',
         coalesce(nullif(btrim(e.v->>'customerPhone'), ''), '-'),
         e.v->>'status',
         (e.v->>'grandTotal')::numeric,
         coalesce((e.v->>'dpPaid')::numeric, 0),
         coalesce(e.v->'items', '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_data->'sales', '[]'::jsonb)) with ordinality as e(v, ord)
   order by e.ord;
end;
$$;
revoke all on function public.replace_all_data(jsonb) from public, anon, authenticated;
grant execute on function public.replace_all_data(jsonb) to authenticated;
