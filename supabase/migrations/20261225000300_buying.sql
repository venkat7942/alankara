-- Buying the way it really happens: shop purchases, split tax, payment schedules, disputes, goods you carry yourself.
alter table public.purchase_orders
  add column kind text not null default 'order' check (kind in ('order','direct','replacement')),
  add column tax_cost_minor bigint not null default 0 check (tax_cost_minor >= 0),
  add column tax_recoverable_minor bigint not null default 0 check (tax_recoverable_minor >= 0),
  add column incoterm text not null default '' check (incoterm in ('','EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DDP')),
  add column details jsonb not null default '{}';

-- A supplier you add yourself is active at once. Something bought in a shop, or sent as a replacement, needs no approval step.
insert into app.state_transitions (entity, from_status, to_status) values
  ('supplier', null, 'active'), ('purchase_order', 'draft', 'accepted');
create function app.guard_direct_order() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'draft' and new.status = 'accepted' and new.kind = 'order' then
    raise exception 'A purchase order cannot go from draft to accepted. Approve and send it first.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger purchase_orders_direct before update of status on public.purchase_orders for each row execute function app.guard_direct_order();

-- When each part of a purchase order is to be paid. The parts of one order add up to 10000.
create table public.payment_terms (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  sort int not null,
  label text not null default '',
  due_when text not null check (due_when in ('confirmed','dispatched','delivered','inspected','date')),
  due_on date,
  percent_bp int not null check (percent_bp between 1 and 10000),
  unique (purchase_order_id, sort),
  check ((due_when = 'date') = (due_on is not null))
);
create table public.shipment_packages (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id),
  kind text not null default 'carton' check (kind in ('carton','pallet','container','bag')),
  number text not null,
  tracking_number text not null default '',
  weight_g int not null default 0 check (weight_g >= 0),
  length_mm int not null default 0 check (length_mm >= 0),
  width_mm int not null default 0 check (width_mm >= 0),
  height_mm int not null default 0 check (height_mm >= 0),
  note text not null default '',
  unique (shipment_id, number)
);
create table public.supplier_disputes (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  status text not null default 'open',
  supplier_id uuid not null references public.suppliers(id),
  purchase_order_id uuid not null references public.purchase_orders(id),
  po_line_id uuid not null references public.po_lines(id),
  receipt_line_id uuid references public.receipt_lines(id),
  reason text not null check (reason in ('damaged','missing','wrong_item','quality','price')),
  quantity int not null check (quantity > 0),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null references public.currencies(code),
  outcome text not null default '' check (outcome in ('','credit','replacement','not_billed')),
  match_exception_id uuid references public.match_exceptions(id),
  replacement_order_id uuid unique references public.purchase_orders(id),
  credit_id uuid references public.supplier_credits(id),
  note text not null default '',
  answer text not null default '',
  created_by uuid,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.supplier_disputes (purchase_order_id);
create index on public.supplier_disputes (match_exception_id);
create index on public.supplier_disputes (credit_id); -- one credit can end several disputes
create index on public.supplier_disputes (supplier_id, status);
insert into app.state_transitions (entity, from_status, to_status) values
  ('supplier_dispute', null, 'open'), ('supplier_dispute', 'open', 'agreed'), ('supplier_dispute', 'open', 'refused'),
  ('supplier_dispute', 'open', 'closed'), ('supplier_dispute', 'agreed', 'open'), ('supplier_dispute', 'agreed', 'closed'),
  ('supplier_dispute', 'refused', 'open');
create trigger t before insert or update of status on public.supplier_disputes for each row execute function app.guard_status('supplier_dispute');

-- Where an approved credit went: against its own bill, a later bill, or back to you as money. What is left is still yours to use.
create table public.supplier_credit_uses (
  id uuid primary key default gen_random_uuid(),
  credit_id uuid not null references public.supplier_credits(id),
  bill_id uuid references public.supplier_bills(id),
  amount_minor bigint not null check (amount_minor > 0),
  reference text not null default '',
  used_on date not null default current_date,
  idempotency_key text unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (bill_id is not null or reference <> '')
);
create index on public.supplier_credit_uses (credit_id);
create index on public.supplier_credit_uses (bill_id);
insert into public.supplier_credit_uses (credit_id, bill_id, amount_minor, used_on, created_by)
select id, bill_id, amount_minor, coalesce(approved_at, created_at)::date, approved_by from public.supplier_credits where status = 'approved';
alter table public.financial_events drop constraint financial_events_type_check, add constraint financial_events_type_check check (type in ('supplier.bill.created','supplier.advance.recorded','supplier.payment.recorded','inventory.received','inventory.adjusted','inventory.written_off','freight.recorded','customs.recorded','sales.invoice.created','customer.payment.received','order.fulfilled','customer.refund.completed','supplier.credit.created','supplier.refund.received','shopify.fee.recorded','shopify.payout.received','foreign_exchange.adjustment'));

do $$ declare t text; begin
  foreach t in array '{payment_terms,shipment_packages,supplier_disputes,supplier_credit_uses}'::text[] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- Suppliers have no rule here: these are your own notes on the deal.
create policy staff_read on public.payment_terms for select to authenticated using ((select app.is_staff()));
create policy staff_read on public.shipment_packages for select to authenticated using ((select app.is_staff()));
create policy staff_read on public.supplier_disputes for select to authenticated using ((select app.has_role('procurement', 'finance', 'warehouse')));
create policy staff_read on public.supplier_credit_uses for select to authenticated using ((select app.has_role('procurement', 'finance')));
