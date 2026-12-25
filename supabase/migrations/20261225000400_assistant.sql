-- The assistant. Conversations belong to one person. What was done stays after a conversation is deleted.
create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.assistant_conversations (user_id, updated_at desc);
create index on public.assistant_conversations (updated_at);

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  seq bigint generated always as identity,
  role text not null check (role in ('user','assistant')),
  -- What the screen shows: text and the fixed kinds of card.
  parts jsonb not null default '[]',
  -- What the model is told about it again in the next question.
  turns jsonb not null default '[]',
  context jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.assistant_messages (conversation_id, seq);

create table public.assistant_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.assistant_conversations(id) on delete set null,
  user_id uuid not null,
  action text not null,
  level text not null check (level in ('read','draft','change','high')),
  -- The exact values, and the card that showed them. Both are emptied when the conversation is deleted.
  input jsonb not null default '{}',
  card jsonb not null default '{}',
  draft_id uuid,
  fingerprint text not null default '',
  status text not null check (status in ('proposed','running','done','failed','cancelled')),
  entity_type text not null default '',
  entity_id text not null default '',
  error_category text not null default '',
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  finished_at timestamptz
);
create index on public.assistant_actions (conversation_id);
create index on public.assistant_actions (user_id, created_at desc);
create index on public.assistant_actions (entity_type, entity_id);

-- One question and what it cost, without a word of it.
create table public.assistant_requests (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  place text not null check (place in ('admin','website')),
  outcome text not null check (outcome in ('answered','stopped','failed','refused','limit')),
  error_category text not null default '',
  actions int not null default 0,
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  ms int not null default 0
);
create index on public.assistant_requests (at desc);

do $$ declare t text; begin
  foreach t in array '{assistant_conversations,assistant_messages,assistant_actions,assistant_requests}'::text[] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy own_read on public.assistant_conversations for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.assistant_messages for select to authenticated using (exists (select 1 from public.assistant_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy own_read on public.assistant_actions for select to authenticated using (user_id = (select auth.uid()));
create policy admin_read on public.assistant_requests for select to authenticated using ((select app.has_role('auditor')));
-- A file dropped into a conversation is as private as the conversation, until it is attached to a record.
create policy own_conversation_files on public.documents as restrictive for select to authenticated using (owner_type <> 'conversation' or uploaded_by = (select auth.uid()));
