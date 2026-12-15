-- Empire HQ: let the Claude connector (server-side, secret key) read and write your HQ tables.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to re-run.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.workspaces, public.workspace_members, public.businesses, public.tasks, public.task_updates,
  public.gst_profile, public.gst_entries, public.gst_filings to service_role;
