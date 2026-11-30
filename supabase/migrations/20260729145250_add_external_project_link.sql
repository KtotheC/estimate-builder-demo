-- Phase 1 the external project tool integration: one external project shell per Estimate Maker project.
-- Estimate options share a public.projects row, so the link belongs here rather than in
-- revisioned estimate JSON.
alter table public.projects
  add column if not exists external_project_id bigint,
  add column if not exists external_sync_status text not null default 'not_linked',
  add column if not exists external_sync_started_at timestamptz,
  add column if not exists external_synced_at timestamptz,
  add column if not exists external_sync_error text;

alter table public.projects
  drop constraint if exists projects_external_sync_status_check;

alter table public.projects
  add constraint projects_external_sync_status_check
  check (external_sync_status in ('not_linked', 'creating', 'linked', 'error'));

create unique index if not exists projects_external_project_id_uidx
  on public.projects(external_project_id)
  where external_project_id is not null;

comment on column public.projects.external_project_id is
  'Project id returned by the external project tool POST /projects. Shared by all estimate options.';
comment on column public.projects.external_sync_status is
  'Phase 1 project-shell integration state. Creating is deliberately fail-closed to prevent duplicates.';

notify pgrst, 'reload schema';
