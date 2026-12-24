-- Suppliers, sourcing, products, purchase orders, inbound shipments, receiving, stock, bills and payments.
create table public.suppliers (
  id uuid primary key default gen_random_uuid(), status text not null default 'invited',
  name text not null, legal_name text not null default '', contact_name text not null default '', email text not null, phone text not null default '',
  address jsonb not null default '{}', country text not null default 'IN', tax_registration text not null default '',
  payment_terms text not null default '', payment_terms_days int not null default 30 check (payment_terms_days between 0 and 365),
  default_currency text not null default 'INR' references public.currencies(code), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.supplier_notes ( -- internal only, never shown to suppliers
  id uuid primary key default gen_random_uuid(), supplier_id uuid not null references public.suppliers(id), body text not null, created_by uuid, created_at timestamptz not null default now()
);
create table public.supplier_users (
  user_id uuid primary key references public.profiles(user_id) on delete cascade, supplier_id uuid not null references public.suppliers(id), created_at timestamptz not null default now()
);
create table public.supplier_invitations (
  id uuid primary key default gen_random_uuid(), supplier_id uuid not null references public.suppliers(id), email text not null, token_hash text not null unique,
  expires_at timestamptz not null, accepted_at timestamptz, revoked_at timestamptz, created_by uuid, created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 200), description text not null default '', category text not null default '', brand text not null default '',
  origin_country text not null default 'IN', hs_code text not null default '', status text not null default 'draft' check (status in ('draft','active','archived')),
  compliance_status text not null default 'pending' check (compliance_status in ('pending','cleared','blocked')), compliance_notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.variants (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id), sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{2,60}$'), barcode text unique,
  title text not null default 'Default', attributes jsonb not null default '{}', weight_g int not null default 0 check (weight_g >= 0),
  price_minor bigint check (price_minor > 0), price_currency text not null default 'USD', reorder_level int not null default 5 check (reorder_level >= 0), reorder_quantity int not null default 20 check (reorder_quantity > 0),
  active boolean not null default true, created_at timestamptz not null default now(), unique (product_id, title)
);
create table public.price_history (
  id bigint generated always as identity primary key, variant_id uuid not null references public.variants(id), price_minor bigint not null, currency text not null,
  landed_cost_minor numeric(16,4), cost_status text, contribution_minor bigint, contribution_margin_bp int, inputs jsonb not null default '{}', set_by uuid, created_at timestamptz not null default now()
);

create table public.proposals (
  id uuid primary key default gen_random_uuid(), supplier_id uuid not null references public.suppliers(id), status text not null default 'draft',
  name text not null, description text not null default '', category text not null default '', manufacturer text not null default '', source_location text not null default '', origin_country text not null default 'IN', hs_code text not null default '',
  currency text not null references public.currencies(code), unit_cost_minor bigint not null check (unit_cost_minor > 0), moq int not null default 1 check (moq > 0), available_quantity int not null default 0 check (available_quantity >= 0),
  lead_time_days int not null default 0 check (lead_time_days >= 0), weight_g int not null default 0 check (weight_g >= 0), length_mm int not null default 0, width_mm int not null default 0, height_mm int not null default 0,
  packaging text not null default '', payment_terms text not null default '', supplier_sku text not null default '', variants jsonb not null default '[]',
  decision_note text not null default '', product_id uuid references public.products(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.proposals (supplier_id, status);
create table public.proposal_messages (
  id uuid primary key default gen_random_uuid(), proposal_id uuid not null references public.proposals(id), side text not null check (side in ('supplier','business')),
  body text not null, offered_unit_cost_minor bigint check (offered_unit_cost_minor > 0), offered_moq int check (offered_moq > 0), created_by uuid, created_at timestamptz not null default now()
);
create table public.supplier_products (
  supplier_id uuid not null references public.suppliers(id), variant_id uuid not null references public.variants(id), supplier_sku text not null default '', currency text not null, unit_cost_minor bigint not null check (unit_cost_minor > 0),
  moq int not null default 1, lead_time_days int not null default 0, updated_at timestamptz not null default now(), primary key (supplier_id, variant_id)
);

create table public.sourcing_requests (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'open', title text not null, description text not null default '', variant_id uuid references public.variants(id),
  quantity int not null check (quantity > 0), needed_by date, created_by uuid, created_at timestamptz not null default now()
);
create table public.sourcing_request_suppliers (request_id uuid not null references public.sourcing_requests(id) on delete cascade, supplier_id uuid not null references public.suppliers(id), primary key (request_id, supplier_id));
create table public.quotations (
  id uuid primary key default gen_random_uuid(), request_id uuid not null references public.sourcing_requests(id), supplier_id uuid not null references public.suppliers(id), status text not null default 'submitted',
  currency text not null references public.currencies(code), unit_cost_minor bigint not null check (unit_cost_minor > 0), moq int not null default 1 check (moq > 0), lead_time_days int not null check (lead_time_days >= 0),
  valid_until date, notes text not null default '', created_at timestamptz not null default now(), unique (request_id, supplier_id)
);
create table public.requisitions (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'submitted', variant_id uuid not null references public.variants(id), quantity int not null check (quantity > 0),
  reason text not null default '', requested_by uuid, purchase_order_id uuid, created_at timestamptz not null default now()
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'draft', supplier_id uuid not null references public.suppliers(id), warehouse_id uuid not null references public.warehouses(id),
  currency text not null references public.currencies(code), fx_rate numeric(18,8) not null check (fx_rate > 0), fx_date date not null, total_minor bigint not null default 0,
  advance_bp int not null default 0 check (advance_bp between 0 and 10000), expected_ship_date date, payment_terms text not null default '', notes text not null default '',
  created_by uuid, approved_by uuid, approved_at timestamptz, response_note text not null default '', created_at timestamptz not null default now()
);
create index on public.purchase_orders (supplier_id, status);
alter table public.requisitions add foreign key (purchase_order_id) references public.purchase_orders(id);
create table public.po_lines (
  id uuid primary key default gen_random_uuid(), purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade, variant_id uuid not null references public.variants(id),
  description text not null, supplier_sku text not null default '', quantity int not null check (quantity > 0), unit_cost_minor bigint not null check (unit_cost_minor > 0),
  shipped int not null default 0, received int not null default 0, accepted int not null default 0, damaged int not null default 0, rejected int not null default 0, missing int not null default 0, billed int not null default 0,
  unique (purchase_order_id, variant_id),
  check (shipped between 0 and quantity), check (received + missing <= shipped), check (accepted + damaged + rejected = received)
);
create table public.po_milestones (
  id uuid primary key default gen_random_uuid(), purchase_order_id uuid not null references public.purchase_orders(id), title text not null, percent int not null check (percent between 0 and 100), note text not null default '', created_by uuid, created_at timestamptz not null default now()
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'preparing', supplier_id uuid not null references public.suppliers(id), warehouse_id uuid not null references public.warehouses(id),
  origin text not null default '', origin_country text not null default 'IN', carrier text not null default '', tracking_number text not null default '', airway_bill text not null default '', cartons int not null default 0 check (cartons >= 0), weight_g int not null default 0 check (weight_g >= 0),
  customs_classification text not null default '', expected_at date, dispatched_at timestamptz, delivered_at timestamptz, exception_note text not null default '', created_by uuid, created_at timestamptz not null default now()
);
-- Import checks are internal, so they live apart from the row suppliers can read.
create table public.shipment_compliance (
  shipment_id uuid primary key references public.shipments(id), status text not null default 'pending' check (status in ('pending','cleared','blocked')), notes text not null default '', reviewed_by uuid, reviewed_at timestamptz
);
create table public.shipment_lines (
  id uuid primary key default gen_random_uuid(), shipment_id uuid not null references public.shipments(id), po_line_id uuid not null references public.po_lines(id), quantity int not null check (quantity > 0),
  received int not null default 0, missing int not null default 0, unique (shipment_id, po_line_id), check (received + missing between 0 and quantity)
);
create index on public.shipment_lines (po_line_id);
create table public.shipment_costs (
  id uuid primary key default gen_random_uuid(), shipment_id uuid not null references public.shipments(id), type text not null check (type in ('freight','insurance','customs','brokerage','packaging','other')), description text not null default '',
  currency text not null references public.currencies(code), amount_minor bigint not null check (amount_minor > 0), fx_rate numeric(18,8) not null, fx_date date not null, base_minor bigint not null check (base_minor >= 0),
  allocation text not null default 'quantity' check (allocation in ('quantity','weight','value','manual')), manual_shares jsonb, from_supplier boolean not null default false, voided boolean not null default false, created_by uuid, created_at timestamptz not null default now()
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(), number text not null unique, shipment_id uuid not null references public.shipments(id), warehouse_id uuid not null references public.warehouses(id),
  idempotency_key text not null unique, note text not null default '', received_by uuid, created_at timestamptz not null default now()
);
create table public.receipt_lines (
  id uuid primary key default gen_random_uuid(), receipt_id uuid not null references public.receipts(id), shipment_line_id uuid not null references public.shipment_lines(id), po_line_id uuid not null references public.po_lines(id), variant_id uuid not null references public.variants(id), bin_id uuid not null references public.bins(id),
  batch_number text not null default '', received int not null check (received >= 0), accepted int not null check (accepted >= 0), damaged int not null default 0 check (damaged >= 0), rejected int not null default 0 check (rejected >= 0), missing int not null default 0 check (missing >= 0), note text not null default '',
  check (accepted + damaged + rejected = received), check (received + missing > 0)
);

-- Stock: the movement ledger is the only way to change a quantity. Triggers keep the balances equal to it.
create table public.lots (
  id uuid primary key default gen_random_uuid(), variant_id uuid not null references public.variants(id), receipt_line_id uuid unique references public.receipt_lines(id), batch_number text not null default '', supplier_id uuid references public.suppliers(id),
  received_at timestamptz not null default now(), unit_cost_minor numeric(16,4) not null default 0 check (unit_cost_minor >= 0), cost_status text not null default 'estimated' check (cost_status in ('estimated','final'))
);
create index on public.lots (variant_id, received_at);
create table public.lot_stock (lot_id uuid not null references public.lots(id), bin_id uuid not null references public.bins(id), on_hand int not null default 0, primary key (lot_id, bin_id), constraint no_negative_bin_stock check (on_hand >= 0));
create table public.variant_stock (
  variant_id uuid not null references public.variants(id), warehouse_id uuid not null references public.warehouses(id), on_hand int not null default 0, reserved int not null default 0,
  available int generated always as (on_hand - reserved) stored, primary key (variant_id, warehouse_id),
  constraint no_negative_stock check (on_hand >= 0), constraint no_overselling check (reserved between 0 and on_hand)
);
create table public.inventory_movements (
  id bigint generated always as identity primary key, idempotency_key text not null unique, variant_id uuid not null references public.variants(id), warehouse_id uuid not null references public.warehouses(id), bin_id uuid not null references public.bins(id), lot_id uuid not null references public.lots(id),
  quantity int not null check (quantity <> 0), type text not null check (type in ('receipt','sale','customer_return','adjustment','write_off','transfer_in','transfer_out','opening')),
  unit_cost_minor numeric(16,4) not null default 0, reference_type text not null, reference_id uuid, reason text not null default '', actor_id uuid, created_at timestamptz not null default now()
);
create index on public.inventory_movements (variant_id, id);
create function app.apply_movement() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.lot_stock (lot_id, bin_id) values (new.lot_id, new.bin_id) on conflict do nothing;
  update public.lot_stock set on_hand = on_hand + new.quantity where lot_id = new.lot_id and bin_id = new.bin_id;
  insert into public.variant_stock (variant_id, warehouse_id) values (new.variant_id, new.warehouse_id) on conflict do nothing;
  update public.variant_stock set on_hand = on_hand + new.quantity where variant_id = new.variant_id and warehouse_id = new.warehouse_id;
  return new;
end $$;
create trigger movement_applies after insert on public.inventory_movements for each row execute function app.apply_movement();
create trigger movements_append_only before update or delete on public.inventory_movements for each row execute function app.append_only();

create table public.supplier_bills (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'submitted', supplier_id uuid not null references public.suppliers(id), purchase_order_id uuid not null references public.purchase_orders(id),
  supplier_invoice_number text not null, invoice_date date not null, due_date date not null, currency text not null, other_charges_minor bigint not null default 0 check (other_charges_minor >= 0), total_minor bigint not null check (total_minor > 0),
  credited_minor bigint not null default 0 check (credited_minor >= 0), paid_minor bigint not null default 0 check (paid_minor >= 0), fx_rate numeric(18,8) not null, fx_date date not null,
  approved_by uuid, approved_at timestamptz, note text not null default '', created_by uuid, created_at timestamptz not null default now(), unique (supplier_id, supplier_invoice_number), check (credited_minor + paid_minor <= total_minor)
);
create table public.supplier_bill_lines (
  id uuid primary key default gen_random_uuid(), bill_id uuid not null references public.supplier_bills(id), po_line_id uuid not null references public.po_lines(id), quantity int not null check (quantity > 0), unit_cost_minor bigint not null check (unit_cost_minor > 0), unique (bill_id, po_line_id)
);
create table public.supplier_returns (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'requested', supplier_id uuid not null references public.suppliers(id), purchase_order_id uuid not null references public.purchase_orders(id), reason text not null, tracking_number text not null default '', created_by uuid, created_at timestamptz not null default now()
);
create table public.supplier_return_lines (id uuid primary key default gen_random_uuid(), return_id uuid not null references public.supplier_returns(id), po_line_id uuid not null references public.po_lines(id), quantity int not null check (quantity > 0), unique (return_id, po_line_id));
create table public.supplier_credits (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'draft', supplier_id uuid not null references public.suppliers(id), bill_id uuid not null references public.supplier_bills(id), return_id uuid references public.supplier_returns(id),
  currency text not null, amount_minor bigint not null check (amount_minor > 0), reason text not null, created_by uuid, approved_by uuid, approved_at timestamptz, created_at timestamptz not null default now()
);
create table public.match_exceptions (
  id uuid primary key default gen_random_uuid(), bill_id uuid not null references public.supplier_bills(id), po_line_id uuid references public.po_lines(id), type text not null check (type in ('quantity','price','other_charges')),
  expected text not null, actual text not null, difference_minor bigint not null, status text not null default 'open' check (status in ('open','resolved','superseded')), resolution text check (resolution in ('credit','accepted')), resolution_note text not null default '',
  credit_id uuid references public.supplier_credits(id), resolved_by uuid, resolved_at timestamptz, created_at timestamptz not null default now()
);
create index on public.match_exceptions (bill_id);
-- A record that money was paid somewhere else. Nothing in this application moves money.
create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(), number text not null unique, kind text not null check (kind in ('advance','bill')), supplier_id uuid not null references public.suppliers(id), purchase_order_id uuid references public.purchase_orders(id), bill_id uuid references public.supplier_bills(id),
  currency text not null, amount_minor bigint not null check (amount_minor > 0), fx_rate numeric(18,8) not null, fx_date date not null, base_minor bigint not null, method text not null, reference text not null, paid_on date not null, idempotency_key text not null unique, recorded_by uuid, created_at timestamptz not null default now(),
  check ((kind = 'advance' and purchase_order_id is not null and bill_id is null) or (kind = 'bill' and bill_id is not null))
);
create table public.payment_allocations (id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.supplier_payments(id), bill_id uuid not null references public.supplier_bills(id), amount_minor bigint not null check (amount_minor > 0), created_at timestamptz not null default now(), unique (payment_id, bill_id));

create table public.landed_cost_runs (
  id uuid primary key default gen_random_uuid(), shipment_id uuid not null references public.shipments(id), status text not null check (status in ('estimated','final','superseded')), absorb_losses boolean not null default false,
  purchase_minor bigint not null, expenses_minor bigint not null, total_minor bigint not null, snapshot jsonb not null, created_by uuid, created_at timestamptz not null default now()
);
create unique index one_final_run on public.landed_cost_runs (shipment_id) where status = 'final';
create table public.landed_cost_lines (
  id uuid primary key default gen_random_uuid(), run_id uuid not null references public.landed_cost_runs(id), lot_id uuid not null references public.lots(id), variant_id uuid not null references public.variants(id), quantity int not null check (quantity > 0),
  purchase_minor bigint not null, allocated jsonb not null, expenses_minor bigint not null, total_minor bigint not null, unit_cost_minor numeric(16,4) not null, check (purchase_minor + expenses_minor = total_minor)
);

create trigger t before insert or update of status on public.suppliers for each row execute function app.guard_status('supplier');
create trigger t before insert or update of status on public.proposals for each row execute function app.guard_status('proposal');
create trigger t before insert or update of status on public.sourcing_requests for each row execute function app.guard_status('sourcing_request');
create trigger t before insert or update of status on public.quotations for each row execute function app.guard_status('quotation');
create trigger t before insert or update of status on public.requisitions for each row execute function app.guard_status('requisition');
create trigger t before insert or update of status on public.purchase_orders for each row execute function app.guard_status('purchase_order');
create trigger t before insert or update of status on public.shipments for each row execute function app.guard_status('shipment');
create trigger t before insert or update of status on public.supplier_bills for each row execute function app.guard_status('supplier_bill');
create trigger t before insert or update of status on public.supplier_credits for each row execute function app.guard_status('supplier_credit');
create trigger t before insert or update of status on public.supplier_returns for each row execute function app.guard_status('supplier_return');
