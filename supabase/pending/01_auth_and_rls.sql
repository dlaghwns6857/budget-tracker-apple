-- ⚠️ NOT APPLIED AUTOMATICALLY. This file deliberately lives outside
-- supabase/migrations/ so that `supabase db push` does not run it on a merge to
-- main. Read supabase/pending/README.md before running any of it.
--
-- What this does: replaces the "anyone with the anon key may read, write and
-- delete everything" policies with per-user ownership.
--
-- Applying this WITHOUT completing step 2 below will make the app look empty,
-- because every existing row has a null user_id and will match no policy.

-- ── Step 1: add the owner column ────────────────────────────────────────────
alter table public.transactions            add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.recurring_transactions  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.categories              add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.budgets                 add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.app_metadata            add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.accounts                add column if not exists user_id uuid references auth.users(id) on delete cascade;

create index if not exists transactions_user_id_idx           on public.transactions (user_id);
create index if not exists recurring_transactions_user_id_idx on public.recurring_transactions (user_id);
create index if not exists categories_user_id_idx             on public.categories (user_id);
create index if not exists budgets_user_id_idx                on public.budgets (user_id);
create index if not exists accounts_user_id_idx               on public.accounts (user_id);

-- ── Step 2: claim the existing rows ─────────────────────────────────────────
-- Replace the literal below with the uuid of YOUR account, then run this block.
-- Find it after signing in once:  select id, email from auth.users where email = 'you@example.com';
--
--   update public.transactions           set user_id = 'PASTE-YOUR-UUID' where user_id is null;
--   update public.recurring_transactions set user_id = 'PASTE-YOUR-UUID' where user_id is null;
--   update public.categories             set user_id = 'PASTE-YOUR-UUID' where user_id is null;
--   update public.budgets                set user_id = 'PASTE-YOUR-UUID' where user_id is null;
--   update public.app_metadata           set user_id = 'PASTE-YOUR-UUID' where user_id is null;
--   update public.accounts               set user_id = 'PASTE-YOUR-UUID' where user_id is null;
--
-- Verify no orphans remain before continuing:
--   select count(*) from public.transactions where user_id is null;   -- must be 0

-- ── Step 3: make ownership mandatory ────────────────────────────────────────
-- Only run this once step 2 reports zero nulls on every table.
--
--   alter table public.transactions           alter column user_id set not null;
--   alter table public.recurring_transactions alter column user_id set not null;
--   alter table public.categories             alter column user_id set not null;
--   alter table public.budgets                alter column user_id set not null;
--   alter table public.accounts               alter column user_id set not null;

-- ── Step 4: replace the open policies ───────────────────────────────────────
-- This project also hosts a game that uses anonymous sign-in, so `authenticated`
-- on its own means nothing: anybody can obtain that role. Ownership plus an
-- explicit is_anonymous check is what actually protects the data.

create or replace function public.is_owner(row_user_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select row_user_id = (select auth.uid())
     and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true';
$$;

do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'recurring_transactions', 'categories', 'budgets', 'app_metadata', 'accounts']
  loop
    execute format('drop policy if exists "Public can read %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Public can write %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Public can update %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Public can delete %1$s" on public.%1$I', t);

    execute format($f$
      create policy "Owner can read %1$s" on public.%1$I
        for select to authenticated using (public.is_owner(user_id));
      create policy "Owner can insert %1$s" on public.%1$I
        for insert to authenticated with check (public.is_owner(user_id));
      create policy "Owner can update %1$s" on public.%1$I
        for update to authenticated using (public.is_owner(user_id)) with check (public.is_owner(user_id));
      create policy "Owner can delete %1$s" on public.%1$I
        for delete to authenticated using (public.is_owner(user_id));
    $f$, t);
  end loop;
end;
$$;

-- ── Step 5: default new rows to the signed-in user ──────────────────────────
-- The client does not send user_id, so the database fills it in.
alter table public.transactions            alter column user_id set default auth.uid();
alter table public.recurring_transactions  alter column user_id set default auth.uid();
alter table public.categories              alter column user_id set default auth.uid();
alter table public.budgets                 alter column user_id set default auth.uid();
alter table public.app_metadata            alter column user_id set default auth.uid();
alter table public.accounts                alter column user_id set default auth.uid();
