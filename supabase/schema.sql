-- Empire HQ database schema
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste all of this > Run.
-- Safe to re-run: it uses "if not exists" / "or replace" where possible.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,   -- null until the invited person signs in
  email text not null default '' check (email = lower(email)),
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#C6F432',
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now()
);

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#7C9CFF',
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  status text not null default 'next' check (status in ('in_progress', 'next', 'waiting', 'done')),
  priority text not null default 'P3' check (priority in ('P1', 'P2', 'P3', 'P4')),
  due_date date,
  due_time text,
  assignee_id uuid references public.workspace_members (id) on delete set null,
  requester_id uuid references public.workspace_members (id) on delete set null,
  next_step text not null default '',
  notes text not null default '',
  steps jsonb not null default '[]'::jsonb,
  timer_started_at timestamptz,
  time_spent_sec int not null default 0,
  created_by uuid references public.workspace_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.task_updates (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  member_id uuid references public.workspace_members (id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

-- Indexes for foreign keys and the queries the app runs
create index if not exists workspaces_owner_idx on public.workspaces (owner_id);
create index if not exists members_workspace_idx on public.workspace_members (workspace_id);
create index if not exists members_user_idx on public.workspace_members (user_id);
create index if not exists members_email_idx on public.workspace_members (email) where user_id is null;
create index if not exists businesses_workspace_idx on public.businesses (workspace_id);
create index if not exists tasks_workspace_idx on public.tasks (workspace_id);
create index if not exists tasks_business_idx on public.tasks (business_id);
create index if not exists tasks_assignee_idx on public.tasks (assignee_id);
create index if not exists tasks_requester_idx on public.tasks (requester_id);
create index if not exists tasks_created_by_idx on public.tasks (created_by);
create index if not exists updates_task_idx on public.task_updates (task_id);
create index if not exists updates_workspace_created_idx on public.task_updates (workspace_id, created_at desc);
create index if not exists updates_member_idx on public.task_updates (member_id);

-- ---------------------------------------------------------------
-- Helper functions (private schema = not reachable through the API)
-- ---------------------------------------------------------------
create schema if not exists private;

create or replace function private.is_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_owner(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select auth.uid())
  );
$$;

-- Members can't move themselves into another workspace or take over someone else's row.
create or replace function private.guard_member_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.workspace_id <> old.workspace_id then
    raise exception 'workspace_id cannot change';
  end if;
  if new.user_id is distinct from old.user_id
     and not (old.user_id is null and new.user_id = (select auth.uid()))
     and not private.is_owner(old.workspace_id) then
    raise exception 'not allowed to change who this member is';
  end if;
  return new;
end;
$$;

revoke all on function private.is_member(uuid) from public;
revoke all on function private.is_owner(uuid) from public;
revoke all on function private.guard_member_update() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.is_owner(uuid) to authenticated;

drop trigger if exists guard_member_update on public.workspace_members;
create trigger guard_member_update before update on public.workspace_members
  for each row execute function private.guard_member_update();

-- ---------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.businesses enable row level security;
alter table public.tasks enable row level security;
alter table public.task_updates enable row level security;

-- workspaces
drop policy if exists "ws select" on public.workspaces;
create policy "ws select" on public.workspaces for select to authenticated
  using (owner_id = (select auth.uid()) or private.is_member(id));
drop policy if exists "ws insert" on public.workspaces;
create policy "ws insert" on public.workspaces for insert to authenticated
  with check (owner_id = (select auth.uid()));
drop policy if exists "ws update" on public.workspaces;
create policy "ws update" on public.workspaces for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists "ws delete" on public.workspaces;
create policy "ws delete" on public.workspaces for delete to authenticated
  using (owner_id = (select auth.uid()));

-- members: everyone in the workspace sees the team; owner manages it;
-- an invited person can see and claim the row that has their email.
drop policy if exists "members select" on public.workspace_members;
create policy "members select" on public.workspace_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_member(workspace_id)
    or private.is_owner(workspace_id)
    or (user_id is null and email = lower((select auth.jwt()) ->> 'email'))
  );
drop policy if exists "members insert" on public.workspace_members;
create policy "members insert" on public.workspace_members for insert to authenticated
  with check (private.is_owner(workspace_id));
drop policy if exists "members update" on public.workspace_members;
create policy "members update" on public.workspace_members for update to authenticated
  using (
    private.is_owner(workspace_id)
    or user_id = (select auth.uid())
    or (user_id is null and email = lower((select auth.jwt()) ->> 'email'))
  )
  with check (private.is_owner(workspace_id) or user_id = (select auth.uid()));
drop policy if exists "members delete" on public.workspace_members;
create policy "members delete" on public.workspace_members for delete to authenticated
  using (private.is_owner(workspace_id) and user_id is distinct from (select auth.uid()));

-- businesses: everyone sees, owner manages
drop policy if exists "biz select" on public.businesses;
create policy "biz select" on public.businesses for select to authenticated
  using (private.is_member(workspace_id));
drop policy if exists "biz insert" on public.businesses;
create policy "biz insert" on public.businesses for insert to authenticated
  with check (private.is_owner(workspace_id));
drop policy if exists "biz update" on public.businesses;
create policy "biz update" on public.businesses for update to authenticated
  using (private.is_owner(workspace_id)) with check (private.is_owner(workspace_id));
drop policy if exists "biz delete" on public.businesses;
create policy "biz delete" on public.businesses for delete to authenticated
  using (private.is_owner(workspace_id));

-- tasks: every member can create, edit and finish tasks
drop policy if exists "tasks select" on public.tasks;
create policy "tasks select" on public.tasks for select to authenticated
  using (private.is_member(workspace_id));
drop policy if exists "tasks insert" on public.tasks;
create policy "tasks insert" on public.tasks for insert to authenticated
  with check (private.is_member(workspace_id));
drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks for update to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));
drop policy if exists "tasks delete" on public.tasks;
create policy "tasks delete" on public.tasks for delete to authenticated
  using (private.is_member(workspace_id));

-- updates (the thread on each task): post as yourself only
drop policy if exists "updates select" on public.task_updates;
create policy "updates select" on public.task_updates for select to authenticated
  using (private.is_member(workspace_id));
drop policy if exists "updates insert" on public.task_updates;
create policy "updates insert" on public.task_updates for insert to authenticated
  with check (
    private.is_member(workspace_id)
    and exists (
      select 1 from public.workspace_members m
      where m.id = member_id and m.workspace_id = task_updates.workspace_id and m.user_id = (select auth.uid())
    )
  );
drop policy if exists "updates delete" on public.task_updates;
create policy "updates delete" on public.task_updates for delete to authenticated
  using (
    exists (select 1 from public.workspace_members m where m.id = member_id and m.user_id = (select auth.uid()))
    or private.is_owner(workspace_id)
  );

-- ---------------------------------------------------------------
-- GST manager (owner only: your money stays private from team members)
-- ---------------------------------------------------------------
create table if not exists public.gst_profile (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  legal_name text not null default '',
  trade_name text not null default '',
  gstin text not null default '',
  state_code text not null default '09',
  reg_type text not null default 'regular' check (reg_type in ('regular', 'composition')),
  filing text not null default 'qrmp' check (filing in ('qrmp', 'monthly')),
  liability_date date,
  udyam text not null default '',
  lut_arn text not null default '',
  lut_fy text not null default '',
  exports boolean not null default false,
  invoice_prefix text not null default 'DE/',
  business_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists public.gst_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('sale', 'credit_note', 'debit_note', 'purchase', 'expense', 'import_service', 'rcm', 'tcs')),
  doc_date date not null,
  doc_no text not null default '',
  party_name text not null default '',
  party_gstin text not null default '',
  party_state text not null default '09',
  supply_type text not null default 'b2c' check (supply_type in ('b2b', 'b2c', 'export')),
  with_lut boolean not null default true,
  business_id uuid references public.businesses (id) on delete set null,
  description text not null default '',
  sac_hsn text not null default '',
  taxable numeric(14, 2) not null default 0,
  rate numeric(5, 2) not null default 18,
  igst numeric(14, 2) not null default 0,
  cgst numeric(14, 2) not null default 0,
  sgst numeric(14, 2) not null default 0,
  itc text not null default 'eligible' check (itc in ('eligible', 'ineligible', 'na')),
  in_2b boolean not null default false,
  paid boolean not null default false,
  paid_on date,
  attachment_path text,
  attachment_name text,
  notes text not null default '',
  created_by uuid references public.workspace_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gst_filings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form text not null,
  period text not null,
  filed_on date,
  arn text not null default '',
  amount numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (workspace_id, form, period)
);

create index if not exists gst_entries_ws_date_idx on public.gst_entries (workspace_id, doc_date desc);
create index if not exists gst_entries_business_idx on public.gst_entries (business_id);
create index if not exists gst_entries_created_by_idx on public.gst_entries (created_by);

alter table public.gst_profile enable row level security;
alter table public.gst_entries enable row level security;
alter table public.gst_filings enable row level security;

do $$
declare t text;
begin
  foreach t in array array['gst_profile', 'gst_entries', 'gst_filings'] loop
    execute format('drop policy if exists "owner all" on public.%I', t);
    execute format('create policy "owner all" on public.%I for all to authenticated using (private.is_owner(workspace_id)) with check (private.is_owner(workspace_id))', t);
  end loop;
end $$;

-- Bill files: private storage bucket, folder = workspace id, owner only
insert into storage.buckets (id, name, public) values ('gst-bills', 'gst-bills', false) on conflict (id) do nothing;

create or replace function private.owns_bill_path(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspaces w
    where w.id::text = split_part(object_name, '/', 1) and w.owner_id = (select auth.uid())
  );
$$;
revoke all on function private.owns_bill_path(text) from public;
grant execute on function private.owns_bill_path(text) to authenticated;

drop policy if exists "gst bills select" on storage.objects;
create policy "gst bills select" on storage.objects for select to authenticated
  using (bucket_id = 'gst-bills' and private.owns_bill_path(name));
drop policy if exists "gst bills insert" on storage.objects;
create policy "gst bills insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'gst-bills' and private.owns_bill_path(name));
drop policy if exists "gst bills update" on storage.objects;
create policy "gst bills update" on storage.objects for update to authenticated
  using (bucket_id = 'gst-bills' and private.owns_bill_path(name))
  with check (bucket_id = 'gst-bills' and private.owns_bill_path(name));
drop policy if exists "gst bills delete" on storage.objects;
create policy "gst bills delete" on storage.objects for delete to authenticated
  using (bucket_id = 'gst-bills' and private.owns_bill_path(name));

-- ---------------------------------------------------------------
-- API access (new tables are not exposed by default) — signed-in users only
-- ---------------------------------------------------------------
revoke all on public.workspaces, public.workspace_members, public.businesses, public.tasks, public.task_updates,
  public.gst_profile, public.gst_entries, public.gst_filings from anon;
grant select, insert, update, delete on public.workspaces, public.workspace_members, public.businesses, public.tasks, public.task_updates,
  public.gst_profile, public.gst_entries, public.gst_filings to authenticated;
-- The Claude connector (api/mcp.js) runs on the server with the secret key (service_role).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.workspaces, public.workspace_members, public.businesses, public.tasks, public.task_updates,
  public.gst_profile, public.gst_entries, public.gst_filings to service_role;

-- ---------------------------------------------------------------
-- Realtime (live sync between phone and laptop)
-- ---------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['workspace_members', 'businesses', 'tasks', 'task_updates', 'gst_entries', 'gst_filings'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------
-- Canvas boards (same as supabase/boards.sql)
-- ---------------------------------------------------------------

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
