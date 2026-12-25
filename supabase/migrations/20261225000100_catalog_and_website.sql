-- Catalog, configurable fields, drafts and published versions, and what the public website may read.
-- `businesses.is_demo` is set by hand, never from a screen.
alter table public.businesses
  add column is_demo boolean not null default false;
-- The tree of categories and subcategories. A category also decides which details a product form asks for.
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id),
  name text not null check (length(name) between 1 and 100), -- as long as the old category text could be
  name_local text not null default '',
  slug text not null unique,
  description text not null default '',
  image_document_id uuid references public.documents(id),
  image_path text not null default '',
  sku_prefix text not null default '',
  hs_code text not null default '',
  shopify_category_id text not null default '',
  google_category text not null default '',
  sort int not null default 0,
  show_on_site boolean not null default true,
  featured boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- Every configurable detail: of products, suppliers, purchases and shipments. You add and change them in Settings, Configurations.
create table public.fields (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('product','supplier','purchase_order','shipment')),
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label text not null check (length(label) between 1 and 80),
  help text not null default '',
  kind text not null check (kind in ('choice','multi_choice','text','long_text','number','date','yes_no')),
  unit text not null default '',
  required boolean not null default false,
  default_value jsonb,
  makes_variants boolean not null default false,
  all_categories boolean not null default false,
  show_if jsonb not null default '{}',
  show_as_filter boolean not null default false,
  show_on_site boolean not null default true,
  show_in_list boolean not null default false,
  section text not null default 'Details',
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (entity, key)
);
-- The allowed answers of a choice field.
create table public.field_choices (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.fields(id),
  value text not null check (value ~ '^[a-z0-9][a-z0-9_]{0,60}$'),
  label text not null,
  group_value text not null default '',
  swatch text not null default '' check (swatch = '' or swatch ~ '^#[0-9a-fA-F]{6}$'),
  sort int not null default 0,
  active boolean not null default true,
  unique (field_id, value)
);
-- Which product fields a category asks for. A subcategory also gets those of its parent.
create table public.category_fields (
  category_id uuid not null references public.categories(id),
  field_id uuid not null references public.fields(id),
  required boolean not null default false,
  sort int not null default 0,
  primary key (category_id, field_id)
);
create index on public.categories (parent_id);
alter table public.products
  add column code text unique,
  add column category_id uuid references public.categories(id),
  add column slug text unique,
  add column display_name text not null default '',
  add column short_description text not null default '',
  add column details jsonb not null default '{}',
  add column care_instructions text not null default '',
  add column tags text[] not null default '{}',
  add column search_keywords text[] not null default '{}',
  add column unit text not null default 'piece',
  add column length_mm int not null default 0,
  add column width_mm int not null default 0,
  add column height_mm int not null default 0,
  add column video_url text not null default '',
  add column web_status text not null default 'draft' check (web_status in ('draft','published','unpublished')),
  add column site_mode text not null default 'sell' check (site_mode in ('sell','coming_soon')),
  add column publish_at timestamptz,
  add column published_at timestamptz,
  add column approved_by uuid,
  add column approved_at timestamptz,
  add column featured boolean not null default false,
  add column badge text not null default '',
  add column web_sort int not null default 0,
  add column meta_title text not null default '',
  add column meta_description text not null default '',
  add column sold_out text not null default 'default' check (sold_out in ('default','show','hide')),
  add column default_supplier_id uuid references public.suppliers(id);
alter table public.variants
  add column sale_price_minor bigint check (sale_price_minor > 0),
  add column sale_from timestamptz,
  add column sale_to timestamptz,
  add column min_price_minor bigint check (min_price_minor > 0),
  add column packaging_cost_minor bigint not null default 0 check (packaging_cost_minor >= 0),
  add column safety_stock int not null default 0 check (safety_stock >= 0);
alter table public.price_history
  add column reason text not null default '';
alter table public.suppliers
  add column details jsonb not null default '{}';
alter table public.shipments
  add column details jsonb not null default '{}',
  add column carried_by text not null default '';
create index on public.products (category_id);
-- Groups for the website, such as Festive Collection. A product can be in many.
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  image_document_id uuid references public.documents(id),
  image_path text not null default '',
  kind text not null default 'manual' check (kind in ('manual','rule')),
  rule jsonb not null default '{}',
  visible_from timestamptz,
  visible_to timestamptz,
  sort int not null default 0,
  show_on_site boolean not null default true,
  featured boolean not null default false,
  created_at timestamptz not null default now()
);
-- Products chosen by hand for a collection.
create table public.collection_products (
  collection_id uuid not null references public.collections(id),
  product_id uuid not null references public.products(id),
  sort int not null default 0,
  primary key (collection_id, product_id)
);
-- Photos of a product and their public copies.
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  variant_id uuid references public.variants(id),
  document_id uuid not null unique references public.documents(id) on delete cascade,
  alt text not null default '',
  sort int not null default 0,
  public_path text not null default '',
  width int not null default 0,
  height int not null default 0,
  created_at timestamptz not null default now()
);
-- Products suggested on another product's page.
create table public.related_products (
  product_id uuid not null references public.products(id),
  related_id uuid not null references public.products(id),
  kind text not null check (kind in ('related','recommended')),
  sort int not null default 0,
  primary key (product_id, related_id, kind),
  check (product_id <> related_id)
);
-- Your words and colors for a status. The status itself and its rules stay in the program.
create table public.status_labels (
  entity text not null,
  status text not null,
  label text not null,
  tone text not null default 'plain' check (tone in ('plain','wait','move','done','stop')),
  primary key (entity, status)
);
-- How a form, a list or the related lists of a record are arranged.
create table public.layouts (
  entity text not null check (entity in ('product','supplier','purchase_order','shipment')),
  kind text not null check (kind in ('form','list','related')),
  config jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (entity, kind)
);
-- Unfinished step-by-step forms, so closing the browser loses nothing.
create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('quick_purchase','supplier','purchase_order','shipment')),
  title text not null default '',
  step int not null default 1,
  data jsonb not null default '{}',
  result_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- What customers see now, and every earlier version. Editing changes the draft; Publish Changes adds a version here.
create table public.publications (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('product','site')),
  entity_id text not null,
  version int not null check (version > 0),
  data jsonb not null,
  live boolean not null default true,
  note text not null default '',
  published_by uuid,
  published_at timestamptz not null default now(),
  unique (entity_type, entity_id, version)
);
-- The draft of every part of the website you manage: home sections, announcement, navigation, footer, About, FAQ and policies.
create table public.site_content (
  key text primary key,
  kind text not null check (kind in ('home','announcement','navigation','footer','filters','page')),
  title text not null default '',
  draft jsonb not null default '{}',
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
-- Keeps old links working when a web address changes.
create table public.url_redirects (
  old_path text primary key,
  new_path text not null,
  created_at timestamptz not null default now()
);
-- Editable drop-down choices that are not product attributes: return reasons, payment methods, carriers, units.
create table public.choice_lists (
  id uuid primary key default gen_random_uuid(),
  list text not null,
  value text not null,
  label text not null,
  sort int not null default 0,
  active boolean not null default true,
  unique (list, value)
);
create index on public.collection_products (product_id);
create index on public.product_images (product_id, sort);
create index on public.drafts (user_id, updated_at desc);
create unique index one_live_version on public.publications (entity_type, entity_id) where live;
-- A published version is history. Only which one is live may change.
create function app.keep_publication() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or to_jsonb(new) - 'live' is distinct from to_jsonb(old) - 'live' then
    raise exception 'publications is append-only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger publications_kept before update or delete on public.publications for each row execute function app.keep_publication();

-- The old category text becomes category records, so nothing you have loses its category.
with names as (select distinct trim(category) as name from public.products where trim(category) <> '')
insert into public.categories (name, slug, sort)
select name, left(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), 60) || '-' || left(md5(name), 4), 900 from names;
update public.products p set category_id = c.id from public.categories c where c.name = trim(p.category);

-- Staff read these. Suppliers and visitors do not. Every change goes through the API's services.
do $$ declare t text; begin
  foreach t in array '{categories,fields,field_choices,category_fields,collections,collection_products,product_images,related_products,status_labels,layouts,drafts,publications,site_content,url_redirects,choice_lists}'::text[] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy staff_read on public.%I for select to authenticated using (%s)', t,
      case when t = 'drafts' then 'user_id = (select auth.uid())' else '(select app.is_staff())' end);
  end loop;
end $$;

-- What a visitor of the website may read, and nothing else. No cost, no supplier, no exact large stock number.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'storefront') then create role storefront nologin; end if;
end $$;
grant storefront to current_user;
create schema site;
-- Everything comes from the published version, so a change in the draft never reaches customers by itself.
create view site.products as
  select p.id, b.data ->> 'slug' as slug, b.data, b.version, p.published_at, p.created_at, (b.data ->> 'featured')::boolean as featured,
    coalesce((b.data ->> 'sort')::int, 0) as web_sort, coalesce(b.data ->> 'sold_out', 'default') as sold_out
  from public.products p join public.publications b on b.entity_type = 'product' and b.entity_id = p.id::text and b.live
  where p.web_status = 'published' and p.status = 'active' and coalesce((b.data ->> 'show_from')::timestamptz <= now(), true);
create view site.stock as
  select v.id as variant_id, v.product_id, v.active, greatest(0, coalesce(s.available, 0) - v.safety_stock)::int as free
  from public.variants v join site.products p on p.id = v.product_id
  left join (select variant_id, sum(available) as available from public.variant_stock join public.warehouses w on w.id = warehouse_id where w.is_default group by variant_id) s on s.variant_id = v.id;
create view site.sellable as -- variants whose copy in Shopify exists
  select m.internal_id as variant_id from public.integration_mappings m join site.stock s on s.variant_id = m.internal_id where m.provider = 'shopify' and m.entity = 'variant';
create view site.categories as
  select id, parent_id, name, name_local, slug, description, image_path, sort, featured from public.categories where active and show_on_site;
create view site.collections as
  select id, name, slug, description, image_path, kind, rule, sort, featured from public.collections
  where show_on_site and (visible_from is null or visible_from <= now()) and (visible_to is null or visible_to > now());
create view site.collection_products as
  select cp.* from public.collection_products cp join site.collections c on c.id = cp.collection_id join site.products p on p.id = cp.product_id;
create view site.fields as
  select id, key, label, kind, unit, makes_variants, show_as_filter, sort from public.fields where entity = 'product' and show_on_site;
create view site.field_choices as
  select c.field_id, c.value, c.label, c.group_value, c.swatch, c.sort from public.field_choices c join site.fields f on f.id = c.field_id;
create view site.content as
  select entity_id as key, data, published_at from public.publications where entity_type = 'site' and live;
create view site.redirects as select old_path, new_path from public.url_redirects;
create view site.shop as
  select name, email, phone, is_demo, (settings ->> 'lowStockAt')::int as low_stock_at, (settings ->> 'exactStock')::boolean as exact_stock, settings ->> 'soldOut' as sold_out, (settings ->> 'returnDays')::int as return_days from public.businesses;
grant usage on schema site to storefront;
grant select on all tables in schema site to storefront;

-- Public, resized copies of photos. Originals stay in the private bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, '{image/webp}')
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Starting categories, collections and fields. You can change all of them in the app.
insert into public.categories (name, name_local, slug, sku_prefix, sort, featured) values
  ('Women''s Ethnic Wear', 'మహిళల దుస్తులు', 'womens-ethnic-wear', 'WOM', 1, true),
  ('Jewellery', 'నగలు', 'jewellery', 'JWL', 2, true),
  ('Accessories', 'యాక్సెసరీలు', 'accessories', 'ACC', 3, true),
  ('Home Décor', 'ఇంటి అలంకరణ', 'home-decor', 'DEC', 4, true),
  ('Pooja Essentials', 'పూజా సామగ్రి', 'pooja-essentials', 'POO', 5, true),
  ('Kids Ethnic Wear', 'పిల్లల దుస్తులు', 'kids-ethnic-wear', 'KID', 6, true);
insert into public.categories (parent_id, name, name_local, slug, sku_prefix, sort)
select p.id, v.name, v.local, v.slug, v.prefix, v.sort from (values
  ('womens-ethnic-wear', 'Sarees', 'చీరలు', 'sarees', 'SAR', 1),
  ('womens-ethnic-wear', 'Kurtis', 'కుర్తీలు', 'kurtis', 'KUR', 2),
  ('womens-ethnic-wear', 'Kurta Sets', 'కుర్తా సెట్లు', 'kurta-sets', 'KST', 3),
  ('womens-ethnic-wear', 'Lehengas', 'లెహంగాలు', 'lehengas', 'LEH', 4),
  ('womens-ethnic-wear', 'Dupattas', 'దుపట్టాలు', 'dupattas', 'DUP', 5),
  ('womens-ethnic-wear', 'Blouses', 'రవికెలు', 'blouses', 'BLO', 6),
  ('womens-ethnic-wear', 'Dresses', 'డ్రెస్సులు', 'dresses', 'DRS', 7),
  ('jewellery', 'Necklaces', 'హారాలు', 'necklaces', 'NEC', 1),
  ('jewellery', 'Earrings', 'చెవి దిద్దులు', 'earrings', 'EAR', 2),
  ('jewellery', 'Bangles', 'గాజులు', 'bangles', 'BAN', 3),
  ('jewellery', 'Bracelets', 'బ్రేస్లెట్లు', 'bracelets', 'BRA', 4),
  ('jewellery', 'Rings', 'ఉంగరాలు', 'rings', 'RNG', 5),
  ('jewellery', 'Anklets', 'పట్టీలు', 'anklets', 'ANK', 6),
  ('jewellery', 'Jewellery Sets', 'నగల సెట్లు', 'jewellery-sets', 'SET', 7),
  ('jewellery', 'Hair Jewellery', 'జడ నగలు', 'hair-jewellery', 'HRJ', 8),
  ('accessories', 'Handbags', 'హ్యాండ్‌బ్యాగులు', 'handbags', 'HBG', 1),
  ('accessories', 'Clutches', 'క్లచ్‌లు', 'clutches', 'CLU', 2),
  ('accessories', 'Potli Bags', 'పొట్లీ సంచులు', 'potli-bags', 'POT', 3),
  ('accessories', 'Hair Accessories', 'జడ అలంకరణ', 'hair-accessories', 'HAC', 4),
  ('accessories', 'Bindis', 'బొట్టు బిళ్ళలు', 'bindis', 'BIN', 5),
  ('accessories', 'Scarves', 'స్కార్ఫ్‌లు', 'scarves', 'SCF', 6),
  ('home-decor', 'Wall Hangings', 'గోడ అలంకరణ', 'wall-hangings', 'WAL', 1),
  ('home-decor', 'Decorative Items', 'అలంకరణ వస్తువులు', 'decorative-items', 'DIT', 2),
  ('home-decor', 'Diyas', 'దీపాలు', 'diyas', 'DIY', 3),
  ('home-decor', 'Table Décor', 'టేబుల్ అలంకరణ', 'table-decor', 'TBL', 4),
  ('home-decor', 'Traditional Décor', 'సంప్రదాయ అలంకరణ', 'traditional-decor', 'TRD', 5),
  ('pooja-essentials', 'Pooja Accessories', 'పూజా వస్తువులు', 'pooja-accessories', 'PAC', 1),
  ('pooja-essentials', 'Decorative Plates', 'పూజా పళ్ళాలు', 'decorative-plates', 'PLT', 2),
  ('pooja-essentials', 'Festival Decorations', 'పండుగ అలంకరణ', 'festival-decorations', 'FES', 3),
  ('pooja-essentials', 'Return Gifts', 'రిటర్న్ గిఫ్ట్‌లు', 'return-gifts', 'GFT', 4),
  ('kids-ethnic-wear', 'Girls Dresses', 'అమ్మాయిల డ్రెస్సులు', 'girls-dresses', 'GDR', 1),
  ('kids-ethnic-wear', 'Lehenga Sets', 'లెహంగా సెట్లు', 'lehenga-sets', 'LST', 2),
  ('kids-ethnic-wear', 'Traditional Wear', 'సంప్రదాయ దుస్తులు', 'traditional-wear', 'TRW', 3)
) v(parent, name, local, slug, prefix, sort) join public.categories p on p.slug = v.parent;
insert into public.collections (name, slug, kind, rule, sort, featured) values
  ('New Arrivals', 'new-arrivals', 'rule', '{"newer_than_days": 60}', 1, true),
  ('Festive Collection', 'festive-collection', 'manual', '{}', 2, true),
  ('Wedding Collection', 'wedding-collection', 'manual', '{}', 3, true),
  ('Everyday Essentials', 'everyday-essentials', 'manual', '{}', 4, false),
  ('Traditional Collection', 'traditional-collection', 'manual', '{}', 5, false),
  ('Gifts Under $25', 'gifts-under-25', 'rule', '{"max_price_minor": 2500}', 6, true),
  ('Under $50', 'under-50', 'rule', '{"max_price_minor": 5000}', 7, false),
  ('Premium Collection', 'premium-collection', 'rule', '{"min_price_minor": 7500}', 8, false),
  ('Seasonal Offers', 'seasonal-offers', 'rule', '{"on_sale": true}', 9, false);
insert into public.fields (entity, key, label, kind, unit, makes_variants, show_as_filter, all_categories, section, sort) values
  ('product', 'color', 'Color', 'choice', '', true, true, true, 'Options', 1),
  ('product', 'size', 'Size', 'choice', '', true, true, false, 'Options', 2),
  ('product', 'bangle_size', 'Bangle size', 'choice', '', true, true, false, 'Options', 3),
  ('product', 'fabric', 'Fabric', 'choice', '', false, true, false, 'Material', 4),
  ('product', 'fiber_content', 'Fiber content', 'text', '', false, false, false, 'Material', 5),
  ('product', 'material', 'Material', 'choice', '', false, true, false, 'Material', 6),
  ('product', 'pattern', 'Pattern', 'choice', '', false, true, false, 'Style', 7),
  ('product', 'work_type', 'Work type', 'choice', '', false, true, false, 'Style', 8),
  ('product', 'sleeve_type', 'Sleeve type', 'choice', '', false, true, false, 'Style', 9),
  ('product', 'fit', 'Fit', 'choice', '', false, true, false, 'Style', 10),
  ('product', 'blouse_included', 'Blouse piece included', 'yes_no', '', false, false, false, 'Style', 11),
  ('product', 'saree_length_m', 'Length', 'number', 'm', false, false, false, 'Size and weight', 12),
  ('product', 'size_chart', 'Size chart', 'long_text', '', false, false, false, 'Size and weight', 13),
  ('product', 'plating', 'Finish', 'choice', '', false, true, false, 'Material', 14),
  ('product', 'stone_type', 'Stone type', 'choice', '', false, true, false, 'Material', 15),
  ('product', 'design', 'Design', 'choice', '', false, false, false, 'Style', 16),
  ('product', 'closure_type', 'Closure', 'choice', '', false, false, false, 'Style', 17),
  ('product', 'adjustable', 'Adjustable', 'yes_no', '', false, true, false, 'Style', 18),
  ('product', 'matching_earrings', 'Matching earrings included', 'yes_no', '', false, true, false, 'Style', 19),
  ('product', 'style', 'Style', 'choice', '', false, false, false, 'Style', 20),
  ('product', 'dimensions', 'Dimensions', 'text', '', false, false, false, 'Size and weight', 21),
  ('product', 'fragile', 'Fragile', 'yes_no', '', false, false, false, 'Handling', 22),
  ('product', 'installation', 'How to hang or set up', 'text', '', false, false, false, 'Handling', 23),
  ('product', 'occasion', 'Occasion', 'multi_choice', '', false, true, true, 'Style', 24);
insert into public.field_choices (field_id, value, label, group_value, swatch, sort)
select f.id, v.value, v.label, v.grp, v.swatch, v.sort from (values
  ('color', 'red', 'Red', 'red', '#b5123a', 1),
  ('color', 'maroon', 'Maroon', 'red', '#6d1b2d', 2),
  ('color', 'pink', 'Pink', 'pink', '#e58fae', 3),
  ('color', 'green', 'Green', 'green', '#17693f', 4),
  ('color', 'emerald_green', 'Emerald green', 'green', '#0f7a52', 5),
  ('color', 'blue', 'Blue', 'blue', '#2b5aa0', 6),
  ('color', 'royal_blue', 'Royal blue', 'blue', '#24408e', 7),
  ('color', 'mustard', 'Mustard', 'yellow', '#d49a1c', 8),
  ('color', 'yellow', 'Yellow', 'yellow', '#f0c93a', 9),
  ('color', 'gold', 'Gold', 'gold', '#c99a2e', 10),
  ('color', 'silver', 'Silver', 'silver', '#b9bcc2', 11),
  ('color', 'ivory', 'Ivory', 'white', '#f3ecdb', 12),
  ('color', 'white', 'White', 'white', '#ffffff', 13),
  ('color', 'black', 'Black', 'black', '#1c1a1f', 14),
  ('color', 'purple', 'Purple', 'purple', '#5f2257', 15),
  ('color', 'orange', 'Orange', 'orange', '#d9692b', 16),
  ('color', 'brown', 'Brown', 'brown', '#7a4b2a', 17),
  ('color', 'multicolor', 'Multicolor', 'multicolor', '', 18),
  ('size', 'xs', 'XS', '', '', 1),
  ('size', 's', 'S', '', '', 2),
  ('size', 'm', 'M', '', '', 3),
  ('size', 'l', 'L', '', '', 4),
  ('size', 'xl', 'XL', '', '', 5),
  ('size', 'xxl', 'XXL', '', '', 6),
  ('size', 'free_size', 'Free size', '', '', 7),
  ('size', '2_3_years', '2-3 years', '', '', 8),
  ('size', '4_5_years', '4-5 years', '', '', 9),
  ('size', '6_7_years', '6-7 years', '', '', 10),
  ('size', '8_9_years', '8-9 years', '', '', 11),
  ('size', '10_11_years', '10-11 years', '', '', 12),
  ('bangle_size', '2_4', '2.4', '', '', 1),
  ('bangle_size', '2_6', '2.6', '', '', 2),
  ('bangle_size', '2_8', '2.8', '', '', 3),
  ('bangle_size', '2_10', '2.10', '', '', 4),
  ('fabric', 'silk', 'Silk', '', '', 1),
  ('fabric', 'cotton', 'Cotton', '', '', 2),
  ('fabric', 'organza', 'Organza', '', '', 3),
  ('fabric', 'georgette', 'Georgette', '', '', 4),
  ('fabric', 'chiffon', 'Chiffon', '', '', 5),
  ('fabric', 'linen', 'Linen', '', '', 6),
  ('fabric', 'banarasi_silk', 'Banarasi silk', '', '', 7),
  ('fabric', 'kanchipuram_silk', 'Kanchipuram silk', '', '', 8),
  ('fabric', 'silk_blend', 'Silk blend', '', '', 9),
  ('fabric', 'rayon', 'Rayon', '', '', 10),
  ('fabric', 'velvet', 'Velvet', '', '', 11),
  ('fabric', 'net', 'Net', '', '', 12),
  ('material', 'brass', 'Brass', '', '', 1),
  ('material', 'copper', 'Copper', '', '', 2),
  ('material', 'alloy', 'Alloy', '', '', 3),
  ('material', 'silver', 'Silver', '', '', 4),
  ('material', 'glass', 'Glass', '', '', 5),
  ('material', 'wood', 'Wood', '', '', 6),
  ('material', 'clay', 'Clay', '', '', 7),
  ('material', 'cotton', 'Cotton', '', '', 8),
  ('material', 'silk', 'Silk', '', '', 9),
  ('material', 'jute', 'Jute', '', '', 10),
  ('material', 'leather', 'Leather', '', '', 11),
  ('material', 'beads', 'Beads', '', '', 12),
  ('material', 'paper', 'Paper', '', '', 13),
  ('material', 'metal', 'Metal', '', '', 14),
  ('pattern', 'plain', 'Plain', '', '', 1),
  ('pattern', 'floral', 'Floral', '', '', 2),
  ('pattern', 'paisley', 'Paisley', '', '', 3),
  ('pattern', 'checks', 'Checks', '', '', 4),
  ('pattern', 'stripes', 'Stripes', '', '', 5),
  ('pattern', 'temple_border', 'Temple border', '', '', 6),
  ('pattern', 'zari_border', 'Zari border', '', '', 7),
  ('pattern', 'printed', 'Printed', '', '', 8),
  ('pattern', 'kalamkari', 'Kalamkari', '', '', 9),
  ('pattern', 'ikat', 'Ikat', '', '', 10),
  ('work_type', 'zari', 'Zari', '', '', 1),
  ('work_type', 'embroidery', 'Embroidery', '', '', 2),
  ('work_type', 'hand_block_print', 'Hand block print', '', '', 3),
  ('work_type', 'mirror_work', 'Mirror work', '', '', 4),
  ('work_type', 'handloom', 'Handloom', '', '', 5),
  ('work_type', 'sequins', 'Sequins', '', '', 6),
  ('work_type', 'none', 'None', '', '', 7),
  ('sleeve_type', 'sleeveless', 'Sleeveless', '', '', 1),
  ('sleeve_type', 'short', 'Short', '', '', 2),
  ('sleeve_type', 'three_quarter', 'Three quarter', '', '', 3),
  ('sleeve_type', 'full', 'Full', '', '', 4),
  ('fit', 'straight', 'Straight', '', '', 1),
  ('fit', 'a_line', 'A-line', '', '', 2),
  ('fit', 'anarkali', 'Anarkali', '', '', 3),
  ('fit', 'relaxed', 'Relaxed', '', '', 4),
  ('plating', 'gold_tone', 'Gold tone', '', '', 1),
  ('plating', 'silver_tone', 'Silver tone', '', '', 2),
  ('plating', 'antique', 'Antique', '', '', 3),
  ('plating', 'rose_gold_tone', 'Rose gold tone', '', '', 4),
  ('plating', 'oxidised', 'Oxidised', '', '', 5),
  ('plating', 'none', 'None', '', '', 6),
  ('stone_type', 'pearl', 'Pearl', '', '', 1),
  ('stone_type', 'kundan', 'Kundan', '', '', 2),
  ('stone_type', 'polki', 'Polki', '', '', 3),
  ('stone_type', 'temple_work', 'Temple work', '', '', 4),
  ('stone_type', 'american_diamond', 'American diamond', '', '', 5),
  ('stone_type', 'glass', 'Glass', '', '', 6),
  ('stone_type', 'no_stone', 'No stone', '', '', 7),
  ('design', 'temple', 'Temple', '', '', 1),
  ('design', 'floral', 'Floral', '', '', 2),
  ('design', 'peacock', 'Peacock', '', '', 3),
  ('design', 'jhumka', 'Jhumka', '', '', 4),
  ('design', 'layered', 'Layered', '', '', 5),
  ('design', 'minimal', 'Minimal', '', '', 6),
  ('closure_type', 'hook', 'Hook', '', '', 1),
  ('closure_type', 'push_back', 'Push back', '', '', 2),
  ('closure_type', 'screw_back', 'Screw back', '', '', 3),
  ('closure_type', 'drawstring', 'Drawstring', '', '', 4),
  ('closure_type', 'slip_on', 'Slip on', '', '', 5),
  ('style', 'traditional', 'Traditional', '', '', 1),
  ('style', 'modern', 'Modern', '', '', 2),
  ('style', 'bridal', 'Bridal', '', '', 3),
  ('style', 'everyday', 'Everyday', '', '', 4),
  ('occasion', 'wedding', 'Wedding', '', '', 1),
  ('occasion', 'festival', 'Festival', '', '', 2),
  ('occasion', 'pooja', 'Pooja', '', '', 3),
  ('occasion', 'party', 'Party', '', '', 4),
  ('occasion', 'everyday', 'Everyday', '', '', 5),
  ('occasion', 'office', 'Office', '', '', 6),
  ('occasion', 'gift', 'Gift', '', '', 7)
) v(field, value, label, grp, swatch, sort) join public.fields f on f.entity = 'product' and f.key = v.field;
insert into public.category_fields (category_id, field_id, required, sort)
select c.id, f.id, v.required, f.sort from (values
  ('womens-ethnic-wear', 'size', false),
  ('kids-ethnic-wear', 'size', false),
  ('bangles', 'bangle_size', false),
  ('womens-ethnic-wear', 'fabric', true),
  ('kids-ethnic-wear', 'fabric', true),
  ('womens-ethnic-wear', 'fiber_content', false),
  ('kids-ethnic-wear', 'fiber_content', false),
  ('jewellery', 'material', true),
  ('accessories', 'material', true),
  ('home-decor', 'material', true),
  ('pooja-essentials', 'material', true),
  ('womens-ethnic-wear', 'pattern', false),
  ('accessories', 'pattern', false),
  ('kids-ethnic-wear', 'pattern', false),
  ('womens-ethnic-wear', 'work_type', false),
  ('kids-ethnic-wear', 'work_type', false),
  ('kurtis', 'sleeve_type', false),
  ('kurta-sets', 'sleeve_type', false),
  ('blouses', 'sleeve_type', false),
  ('dresses', 'sleeve_type', false),
  ('kurtis', 'fit', false),
  ('kurta-sets', 'fit', false),
  ('blouses', 'fit', false),
  ('dresses', 'fit', false),
  ('sarees', 'blouse_included', false),
  ('sarees', 'saree_length_m', false),
  ('dupattas', 'saree_length_m', false),
  ('womens-ethnic-wear', 'size_chart', false),
  ('kids-ethnic-wear', 'size_chart', false),
  ('jewellery', 'plating', false),
  ('jewellery', 'stone_type', false),
  ('jewellery', 'design', false),
  ('jewellery', 'closure_type', false),
  ('jewellery', 'adjustable', false),
  ('necklaces', 'matching_earrings', false),
  ('jewellery-sets', 'matching_earrings', false),
  ('accessories', 'style', false),
  ('accessories', 'dimensions', false),
  ('home-decor', 'dimensions', false),
  ('pooja-essentials', 'dimensions', false),
  ('home-decor', 'fragile', false),
  ('pooja-essentials', 'fragile', false),
  ('home-decor', 'installation', false)
) v(category, field, required) join public.categories c on c.slug = v.category join public.fields f on f.entity = 'product' and f.key = v.field;
insert into public.choice_lists (list, value, label, sort) values
  ('unit', 'piece', 'Piece', 1), ('unit', 'pair', 'Pair', 2), ('unit', 'set', 'Set', 3),
  ('payment_method', 'cash', 'Cash', 1), ('payment_method', 'upi', 'UPI', 2), ('payment_method', 'bank_transfer', 'Bank transfer', 3), ('payment_method', 'card', 'Card', 4),
  ('return_reason', 'wrong_size', 'Does not fit', 1), ('return_reason', 'not_as_described', 'Not as described', 2), ('return_reason', 'damaged', 'Arrived damaged', 3), ('return_reason', 'changed_mind', 'Changed my mind', 4);
insert into public.site_content (key, kind, title, sort, draft) values
  ('home', 'home', 'Home page', 1, '{"sections": [
    {"id": "hero", "kind": "banner", "title": "Drawn by hand, worn for years", "text": "Sarees, jewellery and home pieces from the workshops of India.", "button": "See what is new", "link": "/collections/new-arrivals", "hidden": false},
    {"id": "categories", "kind": "categories", "title": "Shop by category", "hidden": false},
    {"id": "new", "kind": "collection", "title": "New arrivals", "collection": "new-arrivals", "hidden": false},
    {"id": "festive", "kind": "collection", "title": "For the festival", "collection": "festive-collection", "hidden": false},
    {"id": "featured", "kind": "featured", "title": "Chosen by us", "hidden": false}]}'),
  ('announcement', 'announcement', 'Announcement', 2, '{"text": "", "link": "", "from": null, "to": null, "hidden": true}'),
  ('navigation', 'navigation', 'Menu', 3, '{"links": [{"label": "New", "link": "/collections/new-arrivals"}, {"label": "Women", "link": "/shop/womens-ethnic-wear"}, {"label": "Jewellery", "link": "/shop/jewellery"}, {"label": "Accessories", "link": "/shop/accessories"}, {"label": "Home", "link": "/shop/home-decor"}, {"label": "Pooja", "link": "/shop/pooja-essentials"}, {"label": "Kids", "link": "/shop/kids-ethnic-wear"}]}'),
  ('footer', 'footer', 'Footer', 4, '{"text": "", "social": [], "links": [{"label": "About us", "link": "/pages/about"}, {"label": "Contact", "link": "/pages/contact"}, {"label": "FAQ", "link": "/pages/faq"}, {"label": "Shipping", "link": "/pages/shipping"}, {"label": "Returns", "link": "/pages/returns"}, {"label": "Privacy", "link": "/pages/privacy"}, {"label": "Terms", "link": "/pages/terms"}, {"label": "Track an order", "link": "/track"}]}'),
  ('filters', 'filters', 'Filters', 5, '{"order": [], "hidden": []}'),
  ('about', 'page', 'About us', 10, '{"title": "About us", "body": ""}'), ('contact', 'page', 'Contact', 11, '{"title": "Contact", "body": ""}'), ('faq', 'page', 'FAQ', 12, '{"title": "Questions and answers", "body": ""}'),
  ('shipping', 'page', 'Shipping information', 13, '{"title": "Shipping", "body": ""}'), ('returns', 'page', 'Return and refund policy', 14, '{"title": "Returns and refunds", "body": ""}'), ('privacy', 'page', 'Privacy policy', 15, '{"title": "Privacy", "body": ""}'), ('terms', 'page', 'Terms and conditions', 16, '{"title": "Terms", "body": ""}');
