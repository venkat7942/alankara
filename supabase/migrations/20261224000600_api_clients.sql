-- Other companies' systems. Each one acts as a hidden staff user, so roles and row level security apply to it like to a person.
create table public.api_clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (user_id),
  name text not null check (name <> ''),
  scopes text[] not null check (cardinality(scopes) > 0),
  key_hash text not null unique,
  key_prefix text not null,
  requests_per_minute int not null default 60 check (requests_per_minute between 1 and 1000),
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.profiles (user_id),
  created_at timestamptz not null default now()
);
create table public.api_usage (
  client_id uuid not null references public.api_clients (id),
  minute timestamptz not null,
  requests int not null,
  primary key (client_id, minute)
);
create index on public.api_clients (created_by);
alter table public.api_clients enable row level security;
alter table public.api_usage enable row level security;
revoke all on public.api_clients, public.api_usage from anon, authenticated;
grant all on public.api_clients, public.api_usage to service_role;
-- The hash of a key is never readable.
grant select (id, user_id, name, scopes, key_prefix, requests_per_minute, expires_at, last_used_at, revoked_at, created_by, created_at) on public.api_clients to authenticated;
create policy staff_read on public.api_clients for select to authenticated using ((select app.has_role('admin')));
