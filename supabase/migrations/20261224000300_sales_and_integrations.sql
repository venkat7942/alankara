-- Customers, orders, fulfillment, returns, refunds, financial events, webhooks, outbox and mappings.
create table public.customers (
  id uuid primary key default gen_random_uuid(), email text, name text not null default '', phone text not null default '', created_at timestamptz not null default now()
);
create index on public.customers (lower(email));
create table public.orders (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'received', channel text not null default 'shopify' check (channel in ('shopify','direct','replacement')), external_id text, external_name text not null default '', replaces_order_id uuid references public.orders(id),
  customer_id uuid references public.customers(id), warehouse_id uuid not null references public.warehouses(id), currency text not null, subtotal_minor bigint not null default 0, discount_minor bigint not null default 0, shipping_minor bigint not null default 0, tax_minor bigint not null default 0, total_minor bigint not null default 0,
  paid_minor bigint not null default 0, refunded_minor bigint not null default 0, fees_minor bigint not null default 0,
  payment_status text not null default 'pending' check (payment_status in ('pending','authorized','partially_paid','paid','partially_refunded','refunded','voided')),
  fulfillment_status text not null default 'unfulfilled' check (fulfillment_status in ('unfulfilled','partial','fulfilled')),
  return_status text not null default 'none' check (return_status in ('none','requested','in_progress','completed')),
  shipping_address jsonb not null default '{}', invoice_number text unique, exception text not null default '', external_updated_at timestamptz, placed_at timestamptz not null default now(), created_at timestamptz not null default now(), unique (channel, external_id)
);
create index on public.orders (status, placed_at desc);
create table public.order_lines (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id), variant_id uuid references public.variants(id), external_id text, sku text not null default '', title text not null,
  quantity int not null check (quantity >= 0), unit_price_minor bigint not null, discount_minor bigint not null default 0, tax_minor bigint not null default 0, fulfilled int not null default 0, cancelled int not null default 0, returned int not null default 0,
  unique (order_id, external_id), check (fulfilled + cancelled <= quantity), check (returned <= fulfilled)
);
create index on public.order_lines (variant_id);
create table public.reservations (
  id uuid primary key default gen_random_uuid(), order_line_id uuid not null unique references public.order_lines(id), variant_id uuid not null references public.variants(id), warehouse_id uuid not null references public.warehouses(id),
  quantity int not null check (quantity >= 0), wanted int not null check (wanted >= quantity), expires_at timestamptz, created_at timestamptz not null default now()
);
create function app.apply_reservation() returns trigger language plpgsql security definer set search_path = '' as $$
declare d int := new.quantity - case when tg_op = 'UPDATE' then old.quantity else 0 end;
begin
  if d <> 0 then
    insert into public.variant_stock (variant_id, warehouse_id) values (new.variant_id, new.warehouse_id) on conflict do nothing;
    update public.variant_stock set reserved = reserved + d where variant_id = new.variant_id and warehouse_id = new.warehouse_id;
  end if;
  return new;
end $$;
create trigger reservation_applies after insert or update of quantity on public.reservations for each row execute function app.apply_reservation();
create trigger reservations_not_deleted before delete on public.reservations for each row execute function app.append_only();

create table public.fulfillments (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'packed', order_id uuid not null references public.orders(id), carrier text not null default '', tracking_number text not null default '', tracking_url text not null default '' check (tracking_url = '' or tracking_url ~ '^https://'),
  label_url text not null default '', label_provider text not null default 'manual', label_external_id text, shipping_cost_minor bigint not null default 0 check (shipping_cost_minor >= 0), shipped_at timestamptz, delivered_at timestamptz, created_by uuid, created_at timestamptz not null default now()
);
create table public.fulfillment_lines (id uuid primary key default gen_random_uuid(), fulfillment_id uuid not null references public.fulfillments(id), order_line_id uuid not null references public.order_lines(id), quantity int not null check (quantity > 0), unique (fulfillment_id, order_line_id));
create table public.fulfillment_lots (id uuid primary key default gen_random_uuid(), fulfillment_line_id uuid not null references public.fulfillment_lines(id), lot_id uuid not null references public.lots(id), bin_id uuid not null references public.bins(id), quantity int not null check (quantity > 0), unit_cost_minor numeric(16,4) not null);
create table public.customer_returns (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'requested', order_id uuid not null references public.orders(id), reason text not null, external_id text unique, created_by uuid, created_at timestamptz not null default now()
);
create table public.customer_return_lines (
  id uuid primary key default gen_random_uuid(), return_id uuid not null references public.customer_returns(id), order_line_id uuid not null references public.order_lines(id), quantity int not null check (quantity > 0), restocked int not null default 0, damaged int not null default 0, unique (return_id, order_line_id), check (restocked + damaged <= quantity)
);
create table public.refunds (
  id uuid primary key default gen_random_uuid(), number text not null unique, status text not null default 'requested', order_id uuid not null references public.orders(id), return_id uuid references public.customer_returns(id), external_id text unique, currency text not null, amount_minor bigint not null check (amount_minor > 0),
  reason text not null default '', error text not null default '', requested_by uuid, completed_at timestamptz, created_at timestamptz not null default now()
);
create table public.payouts (
  id uuid primary key default gen_random_uuid(), provider text not null default 'shopify', external_id text not null, status text not null, currency text not null, net_minor bigint not null, gross_minor bigint not null, fees_minor bigint not null, issued_on date not null, summary jsonb not null default '{}', created_at timestamptz not null default now(), unique (provider, external_id)
);

-- What Alankara tells Druthion Books. The row is written in the same transaction as the business change.
create table public.financial_events (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id), type text not null check (type in ('supplier.bill.created','supplier.advance.recorded','supplier.payment.recorded','inventory.received','inventory.adjusted','inventory.written_off','freight.recorded','customs.recorded','sales.invoice.created','customer.payment.received','order.fulfilled','customer.refund.completed','supplier.credit.created','shopify.fee.recorded','shopify.payout.received','foreign_exchange.adjustment')),
  source_type text not null, source_id uuid not null, transaction_date date not null, currency text not null, amount_minor bigint not null, fx_rate numeric(18,8), usd_minor bigint, lines jsonb not null default '[]', refs jsonb not null default '{}', idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending','sending','delivered','failed','dead')), books_reference text, retry_count int not null default 0, error_history jsonb not null default '[]', next_attempt_at timestamptz not null default now(), locked_until timestamptz, delivered_at timestamptz, created_at timestamptz not null default now()
);
create index on public.financial_events (status, next_attempt_at);
create index on public.financial_events (source_type, source_id);
create table public.outbox (
  id uuid primary key default gen_random_uuid(), destination text not null check (destination in ('shopify','email')), type text not null, payload jsonb not null default '{}', idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending','sending','delivered','failed','dead','cancelled')), external_reference text, attempts int not null default 0, error_history jsonb not null default '[]', next_attempt_at timestamptz not null default now(), locked_until timestamptz, delivered_at timestamptz, created_at timestamptz not null default now()
);
create index on public.outbox (destination, status, next_attempt_at);
create table public.webhook_inbox (
  id uuid primary key default gen_random_uuid(), provider text not null, event_id text not null, topic text not null, payload jsonb not null, status text not null default 'pending' check (status in ('pending','processing','processed','failed','dead','ignored')),
  attempts int not null default 0, last_error text not null default '', next_attempt_at timestamptz not null default now(), locked_until timestamptz, processed_at timestamptz, created_at timestamptz not null default now(), unique (provider, event_id)
);
create table public.integration_mappings (
  id uuid primary key default gen_random_uuid(), provider text not null, entity text not null check (entity in ('product','variant','inventory_item','location','order','fulfillment')), internal_id uuid not null, external_id text not null, data jsonb not null default '{}', synced_at timestamptz, created_at timestamptz not null default now(),
  unique (provider, entity, internal_id), unique (provider, entity, external_id)
);
create table public.sync_runs (id uuid primary key default gen_random_uuid(), provider text not null, job text not null, ok boolean, summary jsonb not null default '{}', started_at timestamptz not null default now(), finished_at timestamptz);
create index on public.sync_runs (started_at desc);

create trigger t before insert or update of status on public.orders for each row execute function app.guard_status('order');
create trigger t before insert or update of status on public.fulfillments for each row execute function app.guard_status('fulfillment');
create trigger t before insert or update of status on public.customer_returns for each row execute function app.guard_status('customer_return');
create trigger t before insert or update of status on public.refunds for each row execute function app.guard_status('refund');
