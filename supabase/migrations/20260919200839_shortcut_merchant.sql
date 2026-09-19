-- Additive only: existing transactions and ownership policies remain intact.
alter table public.transactions add column if not exists merchant text;
create index if not exists transactions_user_merchant_date_idx
  on public.transactions (user_id, merchant, date) where merchant is not null;
