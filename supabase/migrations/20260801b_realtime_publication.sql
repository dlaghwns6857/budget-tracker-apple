-- Realtime only delivers changes for tables in the supabase_realtime
-- publication. Without this the client subscribes successfully and then never
-- hears anything, which looks exactly like "sync is broken" and is hard to tell
-- apart from a network problem.
--
-- Adding a table to the publication does not widen access: Realtime applies the
-- same RLS policies as a normal read. While the tables are still world-readable
-- that means change events are world-readable too — no worse than the direct
-- reads that are already possible, and it closes when the policies in
-- supabase/pending/01_auth_and_rls.sql are applied.

do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'recurring_transactions', 'categories', 'budgets']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- Deletes arrive with only the primary key unless the replica identity carries
-- more. The client refetches on any change, so the key is all it needs.
alter table public.transactions           replica identity default;
alter table public.recurring_transactions replica identity default;
alter table public.categories             replica identity default;
alter table public.budgets                replica identity default;
