-- A deleted estimate already leaves a tombstone, but project sync writes the project row
-- first. An older browser tab could therefore recreate both rows before it learned about
-- the estimate tombstone. Keep a project-level tombstone and reject both project and
-- estimate writes at the database boundary.

create table if not exists public.deleted_projects (
  id uuid primary key default gen_random_uuid(),
  client_project_id text not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (created_by, client_project_id)
);

create index if not exists deleted_projects_created_by_deleted_at_idx
  on public.deleted_projects(created_by, deleted_at desc);

alter table public.deleted_projects enable row level security;

revoke all on public.deleted_projects from public, anon;
grant select on public.deleted_projects to authenticated;

drop policy if exists "admins read deleted project tombstones" on public.deleted_projects;
drop policy if exists "estimators read own deleted project tombstones" on public.deleted_projects;

create policy "admins read deleted project tombstones"
  on public.deleted_projects for select
  to authenticated
  using (app_private.is_admin());

create policy "estimators read own deleted project tombstones"
  on public.deleted_projects for select
  to authenticated
  using ((select auth.uid()) is not null and created_by = (select auth.uid()));

-- Preserve the deletion of a whole project that an old client has already resurrected.
-- Only mark projects where every current option collides with an estimate tombstone; a
-- project with one intentionally deleted option and other live options must remain writable.
insert into public.deleted_projects (client_project_id, created_by, deleted_at)
select
  project_rows.client_project_id,
  project_rows.created_by,
  max(tombstones.deleted_at)
from public.projects project_rows
join public.estimates estimate_rows
  on estimate_rows.project_record_id = project_rows.id
  and estimate_rows.created_by = project_rows.created_by
left join public.deleted_estimates tombstones
  on tombstones.created_by = estimate_rows.created_by
  and tombstones.client_draft_id = estimate_rows.client_draft_id
where project_rows.client_project_id is not null
group by project_rows.id, project_rows.client_project_id, project_rows.created_by
having count(*) > 0 and count(tombstones.id) = count(*)
on conflict (created_by, client_project_id)
do update set deleted_at = greatest(public.deleted_projects.deleted_at, excluded.deleted_at);

create or replace function app_private.reject_deleted_project_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.client_project_id is not null and exists (
    select 1
    from public.deleted_projects tombstone
    where tombstone.created_by = new.created_by
      and tombstone.client_project_id = new.client_project_id
  ) then
    raise exception 'Deleted project cannot be recreated by sync [deleted-sync]'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create or replace function app_private.reject_deleted_estimate_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.client_draft_id is not null and exists (
    select 1
    from public.deleted_estimates tombstone
    where tombstone.created_by = new.created_by
      and tombstone.client_draft_id = new.client_draft_id
  ) then
    raise exception 'Deleted estimate cannot be recreated by sync [deleted-sync]'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function app_private.reject_deleted_project_write() from public, anon, authenticated;
revoke all on function app_private.reject_deleted_estimate_write() from public, anon, authenticated;

drop trigger if exists projects_reject_deleted_sync on public.projects;
create trigger projects_reject_deleted_sync
  before insert or update on public.projects
  for each row execute function app_private.reject_deleted_project_write();

drop trigger if exists estimates_reject_deleted_sync on public.estimates;
create trigger estimates_reject_deleted_sync
  before insert or update on public.estimates
  for each row execute function app_private.reject_deleted_estimate_write();

-- Record a project tombstone for both a successful server deletion and a project that has
-- not reached the server yet. The latter prevents an older tab from uploading that project
-- after the deleting tab has already removed its local copy.
create or replace function public.delete_project_with_tombstones(input_client_project_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  target_project_id uuid;
  existing_count integer := 0;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.id
  into target_project_id
  from public.projects p
  where p.client_project_id = input_client_project_id
    and p.created_by = current_user_id
  for update;

  if target_project_id is null then
    select count(*)
    into existing_count
    from public.projects p
    where p.client_project_id = input_client_project_id;

    if existing_count > 0 then
      return 'refused';
    end if;

    insert into public.deleted_projects (client_project_id, created_by, deleted_at)
    values (input_client_project_id, current_user_id, now())
    on conflict (created_by, client_project_id)
    do update set deleted_at = excluded.deleted_at;

    return 'absent';
  end if;

  if exists (
    select 1
    from public.estimates e
    where e.project_record_id = target_project_id
      and e.created_by is distinct from current_user_id
  ) then
    return 'refused';
  end if;

  insert into public.deleted_projects (client_project_id, created_by, deleted_at)
  values (input_client_project_id, current_user_id, now())
  on conflict (created_by, client_project_id)
  do update set deleted_at = excluded.deleted_at;

  insert into public.deleted_estimates (client_draft_id, created_by, deleted_at)
  select e.client_draft_id, current_user_id, now()
  from public.estimates e
  where e.project_record_id = target_project_id
    and e.created_by = current_user_id
    and e.client_draft_id is not null
  on conflict (created_by, client_draft_id)
  do update set deleted_at = excluded.deleted_at;

  delete from public.estimates e
  where e.project_record_id = target_project_id
    and e.created_by = current_user_id;

  delete from public.projects p
  where p.id = target_project_id
    and p.created_by = current_user_id;

  if not found then
    return 'refused';
  end if;

  return 'deleted';
end;
$$;

revoke all on function public.delete_project_with_tombstones(text) from public, anon;
grant execute on function public.delete_project_with_tombstones(text) to authenticated;

notify pgrst, 'reload schema';
