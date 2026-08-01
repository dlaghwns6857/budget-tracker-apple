-- Additive only. Nothing here changes who can read or write a row, so it is
-- safe to apply to the live database ahead of the RLS cutover staged in
-- supabase/pending/.

-- Every screen filters transactions by month and the list sorts by date.
create index if not exists transactions_date_idx
  on public.transactions (date desc);

-- The recurring auto-apply checks "does this month already have a row for this
-- recurring item" on every load.
create index if not exists transactions_recurring_id_idx
  on public.transactions (recurring_id)
  where recurring_id is not null;

create index if not exists budgets_month_idx
  on public.budgets (month);

create index if not exists categories_kind_idx
  on public.categories (kind);

-- Supabase's linter flags these two: a function without an explicit search_path
-- resolves unqualified names against whatever the caller's search_path happens
-- to be. Both are SECURITY INVOKER triggers so the exposure is small, but
-- pinning the path costs nothing.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create or replace function public.touch_budget_store_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;
