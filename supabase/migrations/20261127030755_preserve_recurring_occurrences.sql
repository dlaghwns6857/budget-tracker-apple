alter table public.transactions
  add column recurring_date date,
  add column recurring_skipped boolean not null default false;

-- For existing rows the recorded date is the only available occurrence date.
update public.transactions set recurring_date = date where recurring_id is not null;

-- Clients can insert a missing occurrence without overwriting an edit or skip,
-- including when two devices generate the same date at the same time.
create unique index transactions_recurring_occurrence_idx
  on public.transactions (user_id, recurring_id, recurring_date);
