-- Delete a project and all of its estimate options atomically. Each option receives a
-- tombstone first so an older browser/localStorage copy cannot recreate it on the next sync.
-- The caller must own the project; cross-user project deletion remains forbidden.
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

    return case when existing_count > 0 then 'refused' else 'absent' end;
  end if;

  -- Refuse corrupted cross-owner groupings rather than detaching another PM's estimate.
  if exists (
    select 1
    from public.estimates e
    where e.project_record_id = target_project_id
      and e.created_by is distinct from current_user_id
  ) then
    return 'refused';
  end if;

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
