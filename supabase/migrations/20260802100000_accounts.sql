-- Where the money went out of.
--
-- Balances are anchored rather than computed. This app is used as a spending
-- log — five months of data carry a single income row — so
-- "opening + income - expense" would drift wrong from the first day and get
-- worse with use. Instead the user records the balance their bank shows, and
-- only spending after that moment is subtracted.
--
-- A consequence worth knowing: existing transactions need no backfill, because
-- anything dated before an account's `balance_as_of` never enters the sum.

create table if not exists public.accounts (
  id text primary key,
  name text not null,
  kind text not null default 'bank' check (kind in ('bank', 'card', 'cash')),
  color text,
  -- The figure last read off the bank, and when it was read.
  balance integer not null default 0,
  balance_as_of date,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists set_accounts_updated_at on public.accounts;
create trigger set_accounts_updated_at
before update on public.accounts
for each row execute function public.touch_updated_at();

-- Deleting an account must not take its transactions with it; they simply stop
-- being attributed to anything.
alter table public.transactions
  add column if not exists account_id text references public.accounts(id) on delete set null;

create index if not exists transactions_account_id_idx
  on public.transactions (account_id)
  where account_id is not null;

alter table public.accounts enable row level security;

-- Matches the policies on every other table in this app for now. The cutover
-- in supabase/pending/01_auth_and_rls.sql covers this table too.
drop policy if exists "Public can read accounts" on public.accounts;
create policy "Public can read accounts" on public.accounts
for select to anon, authenticated using (true);
drop policy if exists "Public can write accounts" on public.accounts;
create policy "Public can write accounts" on public.accounts
for insert to anon, authenticated with check (true);
drop policy if exists "Public can update accounts" on public.accounts;
create policy "Public can update accounts" on public.accounts
for update to anon, authenticated using (true) with check (true);
drop policy if exists "Public can delete accounts" on public.accounts;
create policy "Public can delete accounts" on public.accounts
for delete to anon, authenticated using (true);
