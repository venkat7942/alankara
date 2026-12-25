-- Sample data in a practice database, the business simulation, and the readiness checks.

create table public.demo_batches (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'catalog' check (kind in ('catalog','simulation')),
  label text not null,
  options jsonb not null default '{}',
  status text not null default 'running' check (status in ('running','ready','failed','reset')),
  -- The work is done in short pieces, so it can stop and go on. `state` remembers what later pieces need.
  done int not null default 0,
  total int not null default 0,
  state jsonb not null default '{}',
  error text not null default '',
  locked_until timestamptz,
  counts jsonb not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now(),
  reset_at timestamptz
);
create table public.demo_records (
  batch_id uuid not null references public.demo_batches(id),
  table_name text not null,
  record_id text not null,
  primary key (table_name, record_id)
);
create index on public.demo_records (batch_id, table_name);

create table public.readiness_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('all','website','inventory','orders','finance','simulation')),
  -- The sample records a simulation made. Empty for a check, which changes nothing.
  batch_id uuid references public.demo_batches(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_by uuid
);
create index on public.readiness_runs (started_at desc);
create index on public.readiness_runs (batch_id);
create table public.readiness_results (
  run_id uuid not null references public.readiness_runs(id) on delete cascade,
  check_key text not null,
  module text not null,
  title text not null,
  severity text not null check (severity in ('blocker','warning','info')),
  outcome text not null check (outcome in ('passed','failed','blocked','not_tested')),
  entity_type text not null default '',
  entity_id text not null default '',
  entity_name text not null default '',
  message text not null,
  resolution text not null default '',
  role text not null default '',
  fix_path text not null default '',
  -- For a scenario: who, where, what was entered, what was expected and what happened.
  evidence jsonb not null default '{}',
  -- Two sizes of one product are two rows.
  primary key (run_id, check_key, entity_type, entity_id, entity_name)
);

do $$ declare t text; begin
  foreach t in array '{demo_batches,demo_records,readiness_runs,readiness_results}'::text[] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy staff_read on public.%I for select to authenticated using ((select app.is_staff()))', t);
  end loop;
end $$;

-- Every row that is added while a batch is being made is written down, also the rows that other rules add by themselves.
create function app.key_of(p_table regclass, p_row jsonb) returns text language sql stable set search_path = '' as $$
  select string_agg(p_row ->> a.attname, '|' order by k.n)
  from pg_catalog.pg_index i cross join unnest(i.indkey::int2[]) with ordinality k(attnum, n)
  join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
  where i.indrelid = p_table and i.indisprimary
$$;
create function app.note_demo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.demo_records (batch_id, table_name, record_id)
  values (current_setting('app.demo_batch')::uuid, tg_table_name, app.key_of(tg_relid, to_jsonb(new)))
  on conflict do nothing;
  return null;
end $$;
do $$ declare t text; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and c.relname not in ('demo_batches','demo_records','readiness_runs','readiness_results','businesses','profiles','staff_roles')
  loop
    execute format('create trigger zz_demo after insert on public.%I for each row when (current_setting(''app.demo_batch'', true) <> '''') execute function app.note_demo()', t);
  end loop;
end $$;

-- History cannot be deleted. The one exception: a row of the batch that is being removed right now, in a practice database.
create function app.demo_going(p_table regclass, p_row jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(current_setting('app.demo_removing', true), '') <> ''
    and exists (select 1 from public.businesses where is_demo)
    and exists (select 1 from public.demo_records d join pg_catalog.pg_class c on c.oid = p_table
      where d.batch_id::text = current_setting('app.demo_removing', true) and d.table_name = c.relname and d.record_id = app.key_of(p_table, p_row))
$$;
create or replace function app.append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and app.demo_going(tg_relid, to_jsonb(old)) then return old; end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end $$;
create or replace function app.keep_publication() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and app.demo_going(tg_relid, to_jsonb(old)) then return old; end if;
  if tg_op = 'DELETE' or to_jsonb(new) - 'live' is distinct from to_jsonb(old) - 'live' then
    raise exception 'publications is append-only' using errcode = '42501';
  end if;
  return new;
end $$;

-- Links from one record to another that keep a row in place: child table and column, parent table and column.
create view app.links with (security_invoker = true) as
  select c.conrelid child, a.attname child_column, c.confrelid parent, b.attname parent_column
  from pg_catalog.pg_constraint c
  join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  join pg_catalog.pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.confrelid::regclass::text not like 'auth.%'
    and c.conrelid::regclass::text not like '%demo_%' and c.conrelid::regclass::text not like '%readiness_%';

/*
 * Prepares the removal of one batch and says what stands in its way.
 * A part of a sample record, such as the count of a sample shipment, belongs to it even when you added it by hand.
 * A record of its own, such as an order, is only named here. Nothing is deleted.
 */
create function app.demo_blockers(p_batch uuid, p_with text[] default '{}')
returns table (table_name text, record_id text) language plpgsql security definer set search_path = '' as $$
declare
  own constant text[] := '{products,suppliers,customers,orders,purchase_orders,shipments,supplier_bills,proposals,sourcing_requests,supplier_payments}';
  -- Of these, the ones that can go along when you ask. A product, supplier or customer of yours never goes: change it instead.
  going constant text[] := '{orders,purchase_orders,shipments,supplier_bills,proposals,sourcing_requests,supplier_payments}';
  -- A bare link between two records goes with either of them.
  link constant text[] := '{related_products,supplier_products}';
  -- Lines of an order go with the order, also the line for a product of yours. Stock of yours that has moved does not.
  lines constant text[] := '{order_lines,po_lines,reservations}';
  -- Lists that everything points to. They say nothing about whose record it is.
  shared constant text[] := '{warehouses,bins,currencies,categories,collections,fields,documents,profiles,businesses}';
  l record; r record; n int; added int; held text;
begin
  if not exists (select 1 from public.businesses where is_demo) then
    raise exception 'Sample data can only be removed in a practice database.' using errcode = 'P0001';
  end if;
  insert into public.demo_records (batch_id, table_name, record_id)
    select p_batch, split_part(w, ':', 1), split_part(w, ':', 2) from unnest(p_with) w where split_part(w, ':', 1) = any (going) on conflict do nothing;
  loop
    added := 0;
    for l in select k.*, c.relname child_name, p.relname parent_name from app.links k
      join pg_catalog.pg_class c on c.oid = k.child join pg_catalog.pg_class p on p.oid = k.parent where c.relname <> all (own)
    loop
      -- Every other parent of the row has to be part of the batch too.
      select coalesce(string_agg(format(
        ' and (t.%1$I is null or exists (select 1 from public.demo_records h where h.batch_id = $1 and h.table_name = %2$L and h.record_id = t.%1$I::text))',
        o.child_column, q.relname), ''), '') into held
      from app.links o join pg_catalog.pg_class q on q.oid = o.parent
      where o.child = l.child and q.relname <> all (shared) and l.child_name <> all (link)
        and not (l.child_name = any (lines) and q.relname = 'variants');
      execute format(
        'insert into public.demo_records (batch_id, table_name, record_id)
         select $1, %1$L, app.key_of(%2$L::regclass, to_jsonb(t)) from %2$s t
         join public.demo_records d on d.batch_id = $1 and d.table_name = %3$L and d.record_id = t.%4$I::text
         where not exists (select 1 from public.demo_records x where x.table_name = %1$L and x.record_id = app.key_of(%2$L::regclass, to_jsonb(t))) %5$s
         on conflict do nothing',
        l.child_name, l.child::regclass, l.parent_name, l.child_column, held) using p_batch;
      get diagnostics n = row_count;
      added := added + n;
    end loop;
    exit when added = 0;
  end loop;
  -- Notes, files and history name their record without a link.
  for r in select * from (values ('status_history','entity_id'),('documents','owner_id'),('financial_events','source_id'),
    ('integration_mappings','internal_id'),('publications','entity_id'),('audit_events','entity_id')) v(t, c)
  loop
    execute format(
      'insert into public.demo_records (batch_id, table_name, record_id)
       select $1, %1$L, t.id::text from public.%1$I t where exists (select 1 from public.demo_records d where d.batch_id = $1 and d.record_id = t.%2$I::text)
       on conflict do nothing', r.t, r.c) using p_batch;
  end loop;
  for l in select k.*, c.relname child_name, p.relname parent_name from app.links k
    join pg_catalog.pg_class c on c.oid = k.child join pg_catalog.pg_class p on p.oid = k.parent
  loop
    -- A line of your own order is named by its order.
    select string_agg(format('case when not exists (select 1 from public.demo_records h where h.batch_id = $1 and h.table_name = %1$L and h.record_id = t.%2$I::text) then %1$L || '':'' || t.%2$I::text end', q.relname, o.child_column), ', ')
      into held from app.links o join pg_catalog.pg_class q on q.oid = o.parent where o.child = l.child and q.relname = any (own) and l.child_name <> all (own);
    return query execute format(
      'select split_part(w, '':'', 1), split_part(w, '':'', 2) from (
       select distinct coalesce(%5$s %1$L || '':'' || app.key_of(%2$L::regclass, to_jsonb(t))) w from %2$s t
       join public.demo_records d on d.batch_id = $1 and d.table_name = %3$L and d.record_id = t.%4$I::text
       where not exists (select 1 from public.demo_records x where x.batch_id = $1 and x.table_name = %1$L and x.record_id = app.key_of(%2$L::regclass, to_jsonb(t)))) f',
      l.child_name, l.child::regclass, l.parent_name, l.child_column, held || ', ') using p_batch;
  end loop;
end $$;

-- Deletes exactly the rows written down for this batch, children before parents. Anything else stops it as a whole.
create function app.remove_demo_batch(p_batch uuid) returns void language plpgsql security definer set search_path = '' as $$
declare waiting text[]; t text;
begin
  if not exists (select 1 from public.businesses where is_demo) then
    raise exception 'Sample data can only be removed in a practice database.' using errcode = 'P0001';
  end if;
  perform set_config('app.demo_removing', p_batch::text, true);
  -- Units of your own products that an order held are free again.
  update public.reservations r set quantity = 0, wanted = 0 from public.demo_records d
    where d.batch_id = p_batch and d.table_name = 'reservations' and d.record_id = r.id::text and r.quantity > 0;
  select array_agg(distinct d.table_name) into waiting from public.demo_records d where d.batch_id = p_batch;
  while cardinality(waiting) > 0 loop
    select w into t from unnest(waiting) w where not exists (
      select 1 from app.links k join pg_catalog.pg_class c on c.oid = k.child join pg_catalog.pg_class p on p.oid = k.parent
      where p.relname = w and c.relname = any (waiting) and c.relname <> w) order by w limit 1;
    if t is null then raise exception 'The sample records point at each other in a circle.'; end if;
    execute format('delete from public.%1$I t using public.demo_records d where d.batch_id = $1 and d.table_name = %1$L and d.record_id = app.key_of(%2$L::regclass, to_jsonb(t))',
      t, format('public.%I', t)) using p_batch;
    waiting := array_remove(waiting, t);
  end loop;
  delete from public.demo_records d where d.batch_id = p_batch;
  perform set_config('app.demo_removing', '', true);
end $$;
revoke all on function app.key_of(regclass, jsonb), app.note_demo(), app.demo_going(regclass, jsonb), app.demo_blockers(uuid, text[]), app.remove_demo_batch(uuid) from public;
revoke all on app.links from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function app.key_of(regclass, jsonb), app.demo_going(regclass, jsonb) to service_role;
  end if;
end $$;
