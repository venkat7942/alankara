-- The cart becomes an order: checkouts, payment events, private order links and limits for visitors.
alter table public.orders
  drop constraint orders_channel_check,
  add constraint orders_channel_check check (channel in ('shopify','practice','direct','replacement')),
  add column billing_address jsonb not null default '{}',
  add column shipping_method text not null default '',
  add column cancel_requested_at timestamptz,
  add column cancel_reason text not null default '';
-- One attempt to pay for a cart. It holds no stock; the order does.
create table public.checkouts (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'open' check (status in ('open','paid','failed','expired')),
  provider text not null check (provider in ('shopify','practice')),
  external_id text,
  url text not null default '',
  idempotency_key text not null unique,
  lines jsonb not null,
  currency text not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  order_id uuid unique references public.orders(id),
  error text not null default '',
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on public.checkouts (status, expires_at);
-- Every payment event as the provider reports it. Never a card number.
create table public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  provider text not null,
  external_id text not null,
  kind text not null check (kind in ('authorization','capture','sale','refund','void')),
  status text not null check (status in ('pending','success','failure','error')),
  currency text not null,
  amount_minor bigint not null check (amount_minor >= 0),
  method text not null default '',
  message text not null default '',
  processed_at timestamptz not null,
  unique (provider, external_id)
);
create index on public.order_payments (order_id);
-- A guest opens one order with a private link. Only a hash of it is kept.
create table public.order_links (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on public.order_links (order_id);
-- How often one visitor, or one email address, asked for something this hour.
create table public.visitor_requests (
  bucket text not null,
  hour timestamptz not null,
  count int not null default 1,
  primary key (bucket, hour)
);
do $$ declare t text; begin
  foreach t in array '{checkouts,order_payments,order_links,visitor_requests}'::text[] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.checkouts, public.order_payments to authenticated;
create policy staff_read on public.checkouts for select to authenticated using ((select app.is_staff()));
create policy staff_read on public.order_payments for select to authenticated using ((select app.is_staff()));
