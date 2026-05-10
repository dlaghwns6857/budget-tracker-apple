create table if not exists public.transactions (
  id text primary key,
  type text not null check (type in ('expense', 'income')),
  amount integer not null check (amount >= 0),
  date date not null,
  main_category text,
  sub_category text,
  category text,
  memo text,
  is_recurring boolean not null default false,
  recurring_id text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.recurring_transactions (
  id text primary key,
  type text not null check (type in ('expense', 'income')),
  amount integer not null check (amount >= 0),
  day integer not null check (day between 1 and 31),
  main_category text,
  sub_category text,
  category text,
  memo text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.categories (
  id text primary key,
  kind text not null check (kind in ('expense', 'income')),
  name text not null,
  color text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (kind, name)
);

create table if not exists public.budgets (
  id text primary key,
  month text not null,
  category text not null,
  amount integer not null check (amount >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (month, category)
);

create table if not exists public.app_metadata (
  key text primary key,
  value jsonb not null default 'null'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_transactions_updated_at on public.transactions;
create trigger set_transactions_updated_at
before update on public.transactions
for each row execute function public.touch_updated_at();

drop trigger if exists set_recurring_transactions_updated_at on public.recurring_transactions;
create trigger set_recurring_transactions_updated_at
before update on public.recurring_transactions
for each row execute function public.touch_updated_at();

drop trigger if exists set_categories_updated_at on public.categories;
create trigger set_categories_updated_at
before update on public.categories
for each row execute function public.touch_updated_at();

drop trigger if exists set_budgets_updated_at on public.budgets;
create trigger set_budgets_updated_at
before update on public.budgets
for each row execute function public.touch_updated_at();

drop trigger if exists set_app_metadata_updated_at on public.app_metadata;
create trigger set_app_metadata_updated_at
before update on public.app_metadata
for each row execute function public.touch_updated_at();

alter table public.transactions enable row level security;
alter table public.recurring_transactions enable row level security;
alter table public.categories enable row level security;
alter table public.budgets enable row level security;
alter table public.app_metadata enable row level security;

drop policy if exists "Public can read transactions" on public.transactions;
create policy "Public can read transactions" on public.transactions
for select to anon, authenticated using (true);
drop policy if exists "Public can write transactions" on public.transactions;
create policy "Public can write transactions" on public.transactions
for insert to anon, authenticated with check (true);
drop policy if exists "Public can update transactions" on public.transactions;
create policy "Public can update transactions" on public.transactions
for update to anon, authenticated using (true) with check (true);
drop policy if exists "Public can delete transactions" on public.transactions;
create policy "Public can delete transactions" on public.transactions
for delete to anon, authenticated using (true);

drop policy if exists "Public can read recurring_transactions" on public.recurring_transactions;
create policy "Public can read recurring_transactions" on public.recurring_transactions
for select to anon, authenticated using (true);
drop policy if exists "Public can write recurring_transactions" on public.recurring_transactions;
create policy "Public can write recurring_transactions" on public.recurring_transactions
for insert to anon, authenticated with check (true);
drop policy if exists "Public can update recurring_transactions" on public.recurring_transactions;
create policy "Public can update recurring_transactions" on public.recurring_transactions
for update to anon, authenticated using (true) with check (true);
drop policy if exists "Public can delete recurring_transactions" on public.recurring_transactions;
create policy "Public can delete recurring_transactions" on public.recurring_transactions
for delete to anon, authenticated using (true);

drop policy if exists "Public can read categories" on public.categories;
create policy "Public can read categories" on public.categories
for select to anon, authenticated using (true);
drop policy if exists "Public can write categories" on public.categories;
create policy "Public can write categories" on public.categories
for insert to anon, authenticated with check (true);
drop policy if exists "Public can update categories" on public.categories;
create policy "Public can update categories" on public.categories
for update to anon, authenticated using (true) with check (true);
drop policy if exists "Public can delete categories" on public.categories;
create policy "Public can delete categories" on public.categories
for delete to anon, authenticated using (true);

drop policy if exists "Public can read budgets" on public.budgets;
create policy "Public can read budgets" on public.budgets
for select to anon, authenticated using (true);
drop policy if exists "Public can write budgets" on public.budgets;
create policy "Public can write budgets" on public.budgets
for insert to anon, authenticated with check (true);
drop policy if exists "Public can update budgets" on public.budgets;
create policy "Public can update budgets" on public.budgets
for update to anon, authenticated using (true) with check (true);
drop policy if exists "Public can delete budgets" on public.budgets;
create policy "Public can delete budgets" on public.budgets
for delete to anon, authenticated using (true);

drop policy if exists "Public can read app_metadata" on public.app_metadata;
create policy "Public can read app_metadata" on public.app_metadata
for select to anon, authenticated using (true);
drop policy if exists "Public can write app_metadata" on public.app_metadata;
create policy "Public can write app_metadata" on public.app_metadata
for insert to anon, authenticated with check (true);
drop policy if exists "Public can update app_metadata" on public.app_metadata;
create policy "Public can update app_metadata" on public.app_metadata
for update to anon, authenticated using (true) with check (true);
