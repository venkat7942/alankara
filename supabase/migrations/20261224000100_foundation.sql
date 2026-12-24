-- Foundation: helpers, people and roles, settings, documents, audit, numbering, state machines.
-- Money is stored in integer minor units (cents, paise) next to a currency code.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  name text not null, legal_name text not null default '', email text not null default '', phone text not null default '',
  address jsonb not null default '{}', tax_id text not null default '',
  base_currency text not null default 'USD', settings jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create table public.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'), name text not null, minor_digits int not null default 2 check (minor_digits between 0 and 3), active boolean not null default true
);
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  currency text not null references public.currencies(code), rate_date date not null,
  usd_per_unit numeric(18,8) not null check (usd_per_unit > 0), source text not null default 'manual',
  created_by uuid, created_at timestamptz not null default now(), unique (currency, rate_date)
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null, full_name text not null default '', active boolean not null default true, created_at timestamptz not null default now()
);
create table public.staff_roles (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  role text not null check (role in ('admin','procurement','warehouse','sales','fulfillment','finance','auditor')),
  granted_by uuid, created_at timestamptz not null default now(), primary key (user_id, role)
);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(), code text not null unique, name text not null, address jsonb not null default '{}',
  is_default boolean not null default false, active boolean not null default true, created_at timestamptz not null default now()
);
create unique index one_default_warehouse on public.warehouses (is_default) where is_default;
create table public.bins (
  id uuid primary key default gen_random_uuid(), warehouse_id uuid not null references public.warehouses(id),
  rack text not null default '', code text not null, active boolean not null default true, unique (warehouse_id, code)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(), owner_type text not null, owner_id uuid not null, supplier_id uuid,
  kind text not null, filename text not null, mime text not null, size_bytes bigint not null check (size_bytes between 1 and 26214400),
  path text not null unique, uploaded boolean not null default false, supplier_visible boolean not null default false,
  sort int not null default 0, uploaded_by uuid, created_at timestamptz not null default now()
);
create index on public.documents (owner_type, owner_id);

-- Audit rows can be added but never changed or removed.
create table public.audit_events (
  id bigint generated always as identity primary key, actor_id uuid, actor_label text not null default 'system',
  action text not null, entity_type text not null, entity_id text not null, details jsonb not null default '{}', created_at timestamptz not null default now()
);
create index on public.audit_events (entity_type, entity_id);
create index on public.audit_events (created_at desc);
create table public.status_history (
  id bigint generated always as identity primary key, entity_type text not null, entity_id uuid not null,
  from_status text, to_status text not null, actor_id uuid, actor_label text not null default 'system', note text not null default '', created_at timestamptz not null default now()
);
create index on public.status_history (entity_type, entity_id, id);
create function app.append_only() returns trigger language plpgsql set search_path = '' as $$
begin raise exception '% is append-only', tg_table_name using errcode = '42501'; end $$;
create trigger audit_append_only before update or delete on public.audit_events for each row execute function app.append_only();
create trigger history_append_only before update or delete on public.status_history for each row execute function app.append_only();

create table app.number_sequences (prefix text primary key, last int not null default 0);
create function app.next_number(p_prefix text) returns text language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into app.number_sequences as s (prefix, last) values (p_prefix, 1) on conflict (prefix) do update set last = s.last + 1 returning last into n;
  return p_prefix || '-' || lpad(n::text, 5, '0');
end $$;

-- Every status column is guarded by this table. A trigger rejects moves that are not listed and writes status_history.
create table app.state_transitions (entity text not null, from_status text, to_status text not null, unique nulls not distinct (entity, from_status, to_status));
create function app.guard_status() returns trigger language plpgsql security definer set search_path = '' as $$
declare prev text := case when tg_op = 'UPDATE' then old.status end;
begin
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  if not exists (select 1 from app.state_transitions t where t.entity = tg_argv[0] and t.from_status is not distinct from prev and t.to_status = new.status) then
    raise exception 'A % cannot go from % to %.', replace(tg_argv[0], '_', ' '), coalesce(replace(prev, '_', ' '), 'nothing'), replace(new.status, '_', ' ') using errcode = 'P0001';
  end if;
  insert into public.status_history (entity_type, entity_id, from_status, to_status, actor_id, actor_label, note)
  values (tg_argv[0], new.id, prev, new.status, nullif(current_setting('app.actor_id', true), '')::uuid,
          coalesce(nullif(current_setting('app.actor_label', true), ''), 'system'), coalesce(current_setting('app.status_note', true), ''));
  return new;
end $$;

insert into app.state_transitions (entity, from_status, to_status)
select split_part(e, ':', 1), nullif(split_part(split_part(e, ':', 2), '>', 1), ''), t
from unnest(array[
  'supplier:>invited', 'supplier:invited>registered', 'supplier:registered>under_review', 'supplier:under_review>approved,registered', 'supplier:approved>active,suspended', 'supplier:active>suspended', 'supplier:suspended>active',
  'proposal:>draft', 'proposal:draft>submitted', 'proposal:submitted>negotiating,approved,rejected,withdrawn', 'proposal:negotiating>approved,rejected,withdrawn', 'proposal:rejected>draft', 'proposal:withdrawn>draft',
  'sourcing_request:>open', 'sourcing_request:open>awarded,closed',
  'quotation:>submitted', 'quotation:submitted>selected,declined,withdrawn', 'quotation:withdrawn>submitted',
  'requisition:>submitted', 'requisition:submitted>approved,rejected', 'requisition:approved>converted',
  'purchase_order:>draft', 'purchase_order:draft>approved,cancelled', 'purchase_order:approved>sent,draft,cancelled', 'purchase_order:sent>accepted,rejected,cancelled', 'purchase_order:rejected>draft,cancelled',
  'purchase_order:accepted>in_procurement,cancelled', 'purchase_order:in_procurement>ready_to_ship,cancelled', 'purchase_order:ready_to_ship>shipped', 'purchase_order:shipped>partially_received,received', 'purchase_order:partially_received>received', 'purchase_order:received>closed',
  'shipment:>preparing', 'shipment:preparing>dispatched,cancelled', 'shipment:dispatched>in_transit', 'shipment:in_transit>customs_clearance,delivered', 'shipment:customs_clearance>released', 'shipment:released>delivered', 'shipment:delivered>inspected',
  'supplier_bill:>submitted', 'supplier_bill:submitted>matched,on_hold,rejected', 'supplier_bill:on_hold>matched,rejected', 'supplier_bill:matched>approved,on_hold,rejected', 'supplier_bill:approved>partially_paid,paid', 'supplier_bill:partially_paid>paid',
  'supplier_credit:>draft', 'supplier_credit:draft>approved,void',
  'supplier_return:>requested', 'supplier_return:requested>approved,cancelled', 'supplier_return:approved>sent_back,disposed', 'supplier_return:sent_back>closed', 'supplier_return:disposed>closed',
  'order:>received', 'order:received>payment_pending,payment_confirmed,cancelled', 'order:payment_pending>payment_confirmed,cancelled', 'order:payment_confirmed>picking,cancelled', 'order:picking>packing,payment_confirmed,cancelled',
  'order:packing>ready_to_ship,picking,cancelled', 'order:ready_to_ship>shipped,picking,cancelled', 'order:shipped>delivered', 'order:delivered>closed',
  'fulfillment:>packed', 'fulfillment:packed>shipped,cancelled', 'fulfillment:shipped>delivered',
  'customer_return:>requested', 'customer_return:requested>approved,rejected', 'customer_return:approved>received,cancelled', 'customer_return:received>inspected', 'customer_return:inspected>refunded,replaced,closed',
  'refund:>requested', 'refund:requested>processing', 'refund:processing>completed,failed', 'refund:failed>processing'
]) e, unnest(string_to_array(split_part(split_part(e, ':', 2), '>', 2), ',')) t;
