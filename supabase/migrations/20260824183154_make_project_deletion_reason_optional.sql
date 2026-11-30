-- PMs only need to identify the project they want the reviewer to review. Keep the existing
-- reason column for historical rows and compatibility with already-deployed clients,
-- but allow new clients to omit it entirely.

alter table public.project_deletion_requests
  drop constraint if exists project_deletion_requests_reason_check;

alter table public.project_deletion_requests
  alter column reason drop not null;

create or replace function public.request_project_deletion(
  input_client_project_id text,
  input_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  normalized_project_id text := nullif(btrim(input_client_project_id), '');
  normalized_reason text := nullif(btrim(input_reason), '');
  target_project public.projects%rowtype;
  existing_request_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if normalized_project_id is null then
    raise exception 'Project ID is required' using errcode = '22023';
  end if;

  select p.*
  into target_project
  from public.projects p
  where p.client_project_id = normalized_project_id
    and p.created_by = current_user_id
  for update;

  if not found then
    if exists (
      select 1
      from public.projects p
      where p.client_project_id = normalized_project_id
    ) then
      raise exception 'Only the project owner can request deletion' using errcode = '42501';
    end if;

    raise exception 'Project not found' using errcode = 'P0002';
  end if;

  select r.id
  into existing_request_id
  from public.project_deletion_requests r
  where r.project_id = target_project.id
    and r.status = 'pending'
  for update;

  if existing_request_id is not null then
    return existing_request_id;
  end if;

  insert into public.project_deletion_requests (
    client_project_id,
    project_id,
    project_owner_id,
    requested_by,
    reason
  )
  values (
    normalized_project_id,
    target_project.id,
    current_user_id,
    current_user_id,
    normalized_reason
  )
  returning id into existing_request_id;

  return existing_request_id;
end;
$$;

revoke all on function public.request_project_deletion(text, text) from public, anon;
grant execute on function public.request_project_deletion(text, text) to authenticated;

notify pgrst, 'reload schema';
