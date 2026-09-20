-- The existing budget-sync channel subscribes to accounts as well as transactions.
-- Missing publication membership can prevent that multi-table subscription.
-- This changes no table grants, RLS policies, rows, or Storage configuration.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'accounts'
  ) then
    alter publication supabase_realtime add table public.accounts;
  end if;
end $$;
