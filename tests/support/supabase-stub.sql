-- Stands in for the parts of Supabase the migrations rely on, so tests can run on plain Postgres.
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin %s', r, case when r = 'service_role' then 'bypassrls' else '' end); end if;
  end loop;
end $$;
create schema extensions; create schema auth; create schema storage;
grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant select on storage.objects to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
