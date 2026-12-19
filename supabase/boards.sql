-- Empire HQ: canvas boards (one per task, one per business, plus boards you open from a box).
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to re-run.

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- what this board belongs to: a task, a business, or a box on another board
  scope text not null check (scope in ('task', 'business', 'box')),
  ref_id uuid,
  parent_id uuid references public.boards (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 300),
  nodes jsonb not null default '[]'::jsonb,
  edges jsonb not null default '[]'::jsonb,
  updated_by uuid references public.workspace_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- keep a board's contents to a sane size (about 1 MB)
  constraint boards_size check (pg_column_size(nodes) + pg_column_size(edges) < 1000000)
);

create index if not exists boards_workspace_idx on public.boards (workspace_id);
create index if not exists boards_parent_idx on public.boards (parent_id);
create index if not exists boards_ref_idx on public.boards (ref_id);
create index if not exists boards_updated_by_idx on public.boards (updated_by);
-- one board per task and per business
create unique index if not exists boards_scope_ref_uniq on public.boards (scope, ref_id) where scope in ('task', 'business');

alter table public.boards enable row level security;

drop policy if exists "boards select" on public.boards;
drop policy if exists "boards insert" on public.boards;
drop policy if exists "boards update" on public.boards;
drop policy if exists "boards delete" on public.boards;
create policy "boards select" on public.boards for select to authenticated
  using (private.is_member(workspace_id));
create policy "boards insert" on public.boards for insert to authenticated
  with check (private.is_member(workspace_id));
create policy "boards update" on public.boards for update to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));
create policy "boards delete" on public.boards for delete to authenticated
  using (private.is_member(workspace_id));

grant select, insert, update, delete on public.boards to authenticated;
grant select, insert, update, delete on public.boards to service_role;

-- Delete a task's or business's board when the task or business is deleted
create or replace function private.drop_owned_board()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.boards where ref_id = old.id and scope = tg_argv[0];
  return old;
end $$;
revoke all on function private.drop_owned_board() from public;
drop trigger if exists tasks_drop_board on public.tasks;
create trigger tasks_drop_board after delete on public.tasks
  for each row execute function private.drop_owned_board('task');
drop trigger if exists businesses_drop_board on public.businesses;
create trigger businesses_drop_board after delete on public.businesses
  for each row execute function private.drop_owned_board('business');

-- Live sync between phone and laptop
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'boards') then
    alter publication supabase_realtime add table public.boards;
  end if;
end $$;
