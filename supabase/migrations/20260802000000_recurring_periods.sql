-- Recurring charges could only be "the Nth of every month". A weekly commute
-- pass or a yearly insurance premium had no way to be expressed.
--
-- Additive and backwards compatible: `day` stays and keeps its meaning, and
-- every existing row is monthly, which is what the default says. Nothing has to
-- be backfilled.

alter table public.recurring_transactions
  add column if not exists period text not null default 'monthly';

alter table public.recurring_transactions
  add column if not exists weekday smallint;

alter table public.recurring_transactions
  add column if not exists month smallint;

-- Biweekly counts whole weeks from this date so the cadence survives month
-- boundaries — every other Monday, not the 1st and 3rd of a month.
alter table public.recurring_transactions
  add column if not exists anchor date;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'recurring_transactions_period_check'
  ) then
    alter table public.recurring_transactions
      add constraint recurring_transactions_period_check
      check (period in ('monthly', 'weekly', 'biweekly', 'yearly'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'recurring_transactions_weekday_check'
  ) then
    alter table public.recurring_transactions
      add constraint recurring_transactions_weekday_check
      check (weekday is null or weekday between 0 and 6);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'recurring_transactions_month_check'
  ) then
    alter table public.recurring_transactions
      add constraint recurring_transactions_month_check
      check (month is null or month between 1 and 12);
  end if;
end;
$$;
