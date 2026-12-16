-- Each account owns one versioned garden collection. A single write commits
-- edits to layouts and the custom plant catalog together.
create table public.garden_workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null,
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and data ? 'gardens' and data ? 'custom'
    and jsonb_typeof(data->'gardens') = 'array'
    and jsonb_typeof(data->'custom') = 'array'
    and octet_length(data::text) <= 5000000
  )
);
alter table public.garden_workspaces enable row level security;
revoke all on public.garden_workspaces from public, anon, authenticated;
grant select, insert, update, delete on public.garden_workspaces to authenticated;
create policy personal_workspace on public.garden_workspaces
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
