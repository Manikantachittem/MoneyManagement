-- Run this once in Supabase: SQL Editor > New query > paste > Run.
-- One row per signed-in user holding all their cards, accounts and investments as JSON.
create table if not exists public.vaults (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Row Level Security: each user can only ever read or change their own row.
alter table public.vaults enable row level security;

create policy "read own vault"   on public.vaults for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own vault" on public.vaults for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own vault" on public.vaults for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own vault" on public.vaults for delete to authenticated using ((select auth.uid()) = user_id);
