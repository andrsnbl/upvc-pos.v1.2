-- Data awal (master data contoh). Aman dijalankan ulang: tidak menimpa data yang sudah ada.

insert into public.settings (id, store_name, min_area_sqm, store_address, store_phone) values (1, 'Toko Kusen uPVC Mandiri', 1, '', '')
on conflict (id) do nothing;

insert into public.products (id, name, category, type, leaves, price_per_sqm, description) values
  ('prd-1', 'Pintu Swing 1 Daun Set', 'Pintu', 'Swing', 1, 1150000, '1 Daun Pintu + Kusen uPVC + Engsel & Kunci Standar'),
  ('prd-2', 'Pintu Swing 2 Daun Kupu Tarung Set', 'Pintu', 'Swing', 2, 1300000, '2 Daun Pintu + Kusen + Grendel Tanam & Kunci Standar'),
  ('prd-3', 'Pintu Sliding 1 Daun Set', 'Pintu', 'Sliding', 1, 1350000, '1 Daun Geser + Rel Aluminium Heavy Duty + Kunci Kait'),
  ('prd-4', 'Pintu Sliding 2 Daun Set', 'Pintu', 'Sliding', 2, 1450000, '2 Daun Geser + Rel Ganda + Kunci Kait Standar'),
  ('prd-5', 'Jendela Casement Swing/Jungkit 1 Daun Set', 'Jendela', 'Swing', 1, 850000, '1 Daun Jendela + Kusen + Engsel Friction Stay & Rambuncis'),
  ('prd-6', 'Jendela Casement 2 Daun Set', 'Jendela', 'Swing', 2, 950000, '2 Daun Jendela + Tiang Tengah + Engsel & Rambuncis Standar'),
  ('prd-7', 'Jendela Sliding 2 Daun Set', 'Jendela', 'Sliding', 2, 1050000, '2 Daun Geser + Rel Jendela + Kunci Pengait Standar'),
  ('prd-8', 'Kusen Kaca Mati / Fixed Set', 'Jendela', 'Fixed', 0, 650000, 'Frame Kusen uPVC + List Kaca (Glass Bead) Standar')
on conflict (id) do nothing;

insert into public.colors (id, name, hex, extra_per_sqm) values
  ('col-1', 'Putih Standar', '#ffffff', 0),
  ('col-2', 'Cokelat Gelap', '#4a2e1b', 120000),
  ('col-3', 'Hitam Matte', '#1e1e1e', 120000),
  ('col-4', 'Motif Serat Kayu', '#9a5b25', 250000)
on conflict (id) do nothing;

insert into public.glass (id, name, price_per_sqm) values
  ('gls-1', 'Tanpa Kaca / Panel uPVC', 0),
  ('gls-2', 'Kaca Polos 5mm', 150000),
  ('gls-3', 'Kaca Riben 5mm', 180000),
  ('gls-4', 'Kaca Es / Buram 5mm', 200000),
  ('gls-5', 'Kaca Tempered 8mm', 420000)
on conflict (id) do nothing;

insert into public.addons (id, name, unit, price) values
  ('add-1', 'Handle & Kunci Multipoint Premium', 'set', 225000),
  ('add-2', 'Kawat Nyamuk / Insect Screen', 'unit', 250000),
  ('add-3', 'Jasa Pasang & Sealant', 'titik', 150000)
on conflict (id) do nothing;
