-- Estimates and projects are created in the browser and carry client-generated ids
-- ("estimate-<uuid>", "project-<uuid>", or a stable hash for legacy drafts). Those are
-- not uuids, so they cannot be the primary key; they are the sync key instead.
--
-- Without a unique constraint the sync had to read-then-insert, which races: two tabs
-- (or a retry) both miss the lookup and insert, after which .maybeSingle() throws on
-- every later save of that draft. Upsert on a unique key is atomic and idempotent.
--
-- Uniqueness is per user, not global: `projectRecordIdForDraft` derives its id from the
-- project's fields, so two PMs who both quote a project named "Acme Spring Summit" would otherwise
-- collide and one of them could never sync. The legacy "estimate-default" id has the
-- same problem.
--
-- These are plain (non-partial) unique constraints so PostgREST can infer them for
-- on_conflict. NULLs are distinct in Postgres, so rows without a client id are unaffected.

alter table public.projects
  add column if not exists client_project_id text;

create unique index if not exists projects_created_by_client_project_id_key
  on public.projects(created_by, client_project_id);

-- Replace the non-unique lookup index with a unique one. Safe to build: no deployed
-- environment has synced estimates yet (the client never wrote to this table).
do $$
begin
  if exists (
    select 1
    from (
      select created_by, client_draft_id
      from public.estimates
      where client_draft_id is not null
      group by created_by, client_draft_id
      having count(*) > 1
    ) duplicates
  ) then
    raise exception 'Duplicate (created_by, client_draft_id) rows exist; deduplicate before applying';
  end if;
end $$;

drop index if exists public.estimates_client_draft_id_idx;

create unique index if not exists estimates_created_by_client_draft_id_key
  on public.estimates(created_by, client_draft_id);

-- Options of a project are listed in creation order.
create index if not exists estimates_project_record_created_at_idx
  on public.estimates(project_record_id, created_at);
