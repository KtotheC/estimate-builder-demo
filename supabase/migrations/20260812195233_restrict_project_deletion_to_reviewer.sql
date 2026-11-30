-- Project deletion is deliberately narrower than the general admin role. The reviewer is the
-- only production operator who may review requests or handle recovery payloads.
-- Use auth.users.email for the identity check: public.profiles.email is admin-editable
-- and therefore must not be the authorization source.

create or replace function app_private.is_project_deletion_reviewer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = (select auth.uid())
      and lower(btrim(coalesce(u.email, ''))) = 'reviewer@example.com'
      and p.role = 'admin'::public.app_role
  );
$$;

revoke all on function app_private.is_project_deletion_reviewer() from public, anon, authenticated;
grant execute on function app_private.is_project_deletion_reviewer() to authenticated;

drop policy if exists "owners and admins read project deletion requests"
  on public.project_deletion_requests;
drop policy if exists "owners and reviewer read project deletion requests"
  on public.project_deletion_requests;
create policy "owners and reviewer read project deletion requests"
  on public.project_deletion_requests for select
  to authenticated
  using (
    app_private.is_project_deletion_reviewer()
    or project_owner_id = (select auth.uid())
  );

drop policy if exists "admins read deleted project backups"
  on public.deleted_project_backups;
drop policy if exists "reviewer reads deleted project backups"
  on public.deleted_project_backups;
create policy "reviewer reads deleted project backups"
  on public.deleted_project_backups for select
  to authenticated
  using (app_private.is_project_deletion_reviewer());

-- Keep the original, already-reviewed transaction bodies as private implementation
-- functions. Public wrappers below add the reviewer-only gate before those bodies run.
alter function public.cancel_project_deletion(uuid) set schema app_private;
alter function public.admin_reject_project_deletion(uuid, text) set schema app_private;
alter function public.admin_approve_project_deletion(uuid) set schema app_private;
alter function public.admin_restore_deleted_project(uuid) set schema app_private;
alter function public.admin_purge_deleted_project(uuid) set schema app_private;

revoke all on function app_private.cancel_project_deletion(uuid) from public, anon, authenticated;
revoke all on function app_private.admin_reject_project_deletion(uuid, text) from public, anon, authenticated;
revoke all on function app_private.admin_approve_project_deletion(uuid) from public, anon, authenticated;
revoke all on function app_private.admin_restore_deleted_project(uuid) from public, anon, authenticated;
revoke all on function app_private.admin_purge_deleted_project(uuid) from public, anon, authenticated;

create or replace function public.cancel_project_deletion(input_request_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  request_owner_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select r.project_owner_id
  into request_owner_id
  from public.project_deletion_requests r
  where r.id = input_request_id;

  if not found then
    return 'absent';
  end if;

  if request_owner_id is distinct from current_user_id
     and not app_private.is_project_deletion_reviewer() then
    return 'refused';
  end if;

  return app_private.cancel_project_deletion(input_request_id);
end;
$$;

create or replace function public.admin_reject_project_deletion(
  input_request_id uuid,
  input_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.is_project_deletion_reviewer() then
    raise exception 'Project deletion reviewer access required' using errcode = '42501';
  end if;

  return app_private.admin_reject_project_deletion(input_request_id, input_note);
end;
$$;

create or replace function public.admin_approve_project_deletion(input_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.is_project_deletion_reviewer() then
    raise exception 'Project deletion reviewer access required' using errcode = '42501';
  end if;

  return app_private.admin_approve_project_deletion(input_request_id);
end;
$$;

create or replace function public.admin_restore_deleted_project(input_backup_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.is_project_deletion_reviewer() then
    raise exception 'Project deletion reviewer access required' using errcode = '42501';
  end if;

  return app_private.admin_restore_deleted_project(input_backup_id);
end;
$$;

create or replace function public.admin_purge_deleted_project(input_backup_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.is_project_deletion_reviewer() then
    raise exception 'Project deletion reviewer access required' using errcode = '42501';
  end if;

  return app_private.admin_purge_deleted_project(input_backup_id);
end;
$$;

create or replace function public.delete_project_with_tombstones(input_client_project_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  raise exception 'Direct project deletion is retired; request Reviewer approval first'
    using errcode = '42501';
end;
$$;

revoke all on function public.cancel_project_deletion(uuid) from public, anon;
revoke all on function public.admin_reject_project_deletion(uuid, text) from public, anon;
revoke all on function public.admin_approve_project_deletion(uuid) from public, anon;
revoke all on function public.admin_restore_deleted_project(uuid) from public, anon;
revoke all on function public.admin_purge_deleted_project(uuid) from public, anon;
revoke all on function public.delete_project_with_tombstones(text) from public, anon;

grant execute on function public.cancel_project_deletion(uuid) to authenticated;
grant execute on function public.admin_reject_project_deletion(uuid, text) to authenticated;
grant execute on function public.admin_approve_project_deletion(uuid) to authenticated;
grant execute on function public.admin_restore_deleted_project(uuid) to authenticated;
grant execute on function public.admin_purge_deleted_project(uuid) to authenticated;
grant execute on function public.delete_project_with_tombstones(text) to authenticated;

notify pgrst, 'reload schema';
