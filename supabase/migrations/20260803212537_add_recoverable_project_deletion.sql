-- Add a durable, admin-controlled recovery path for destructive project deletion.
-- Existing tombstones remain the anti-resurrection boundary for stale clients.

create table if not exists public.project_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  client_project_id text not null,
  project_id uuid references public.projects(id) on delete set null,
  project_owner_id uuid not null references public.profiles(id),
  requested_by uuid not null references public.profiles(id),
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id),
  resolution_note text,
  check (length(btrim(client_project_id)) > 0)
);

create unique index if not exists project_deletion_requests_one_pending_idx
  on public.project_deletion_requests(project_id)
  where status = 'pending' and project_id is not null;

create index if not exists project_deletion_requests_owner_status_idx
  on public.project_deletion_requests(project_owner_id, status, requested_at desc);

create index if not exists project_deletion_requests_client_project_idx
  on public.project_deletion_requests(client_project_id, requested_at desc);

create table if not exists public.deleted_project_backups (
  id uuid primary key default gen_random_uuid(),
  client_project_id text not null,
  original_project_id uuid not null,
  project_owner_id uuid not null references public.profiles(id),
  request_id uuid references public.project_deletion_requests(id),
  snapshot_version integer not null default 1 check (snapshot_version > 0),
  snapshot jsonb check (snapshot is null or jsonb_typeof(snapshot) = 'object'),
  status text not null default 'deleted'
    check (status in ('deleted', 'restored', 'purged')),
  deleted_at timestamptz not null default now(),
  deleted_by uuid not null references public.profiles(id),
  purge_after timestamptz not null default (now() + interval '90 days'),
  restored_at timestamptz,
  restored_by uuid references public.profiles(id),
  purged_at timestamptz,
  purged_by uuid references public.profiles(id)
);

create unique index if not exists deleted_project_backups_request_idx
  on public.deleted_project_backups(request_id)
  where request_id is not null;

create index if not exists deleted_project_backups_owner_status_idx
  on public.deleted_project_backups(project_owner_id, status, deleted_at desc);

create index if not exists deleted_project_backups_client_project_idx
  on public.deleted_project_backups(client_project_id, deleted_at desc);

alter table public.project_deletion_requests enable row level security;
alter table public.deleted_project_backups enable row level security;

revoke all on public.project_deletion_requests from public, anon, authenticated;
revoke all on public.deleted_project_backups from public, anon, authenticated;
grant select on public.project_deletion_requests to authenticated;
grant select on public.deleted_project_backups to authenticated;

drop policy if exists "owners and admins read project deletion requests"
  on public.project_deletion_requests;
create policy "owners and admins read project deletion requests"
  on public.project_deletion_requests for select
  to authenticated
  using (
    app_private.is_admin()
    or project_owner_id = (select auth.uid())
  );

drop policy if exists "admins read deleted project backups"
  on public.deleted_project_backups;
create policy "admins read deleted project backups"
  on public.deleted_project_backups for select
  to authenticated
  using (app_private.is_admin());

create or replace function public.request_project_deletion(
  input_client_project_id text,
  input_reason text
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

  if normalized_reason is null then
    raise exception 'Deletion reason is required' using errcode = '22023';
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

create or replace function public.cancel_project_deletion(input_request_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  request_row public.project_deletion_requests%rowtype;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select r.*
  into request_row
  from public.project_deletion_requests r
  where r.id = input_request_id
  for update;

  if not found then
    return 'absent';
  end if;

  if not (app_private.is_admin() or request_row.project_owner_id = current_user_id) then
    return 'refused';
  end if;

  if request_row.status <> 'pending' then
    return 'refused';
  end if;

  update public.project_deletion_requests
  set status = 'cancelled',
      resolved_at = now(),
      resolved_by = current_user_id
  where id = input_request_id;

  return 'cancelled';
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
declare
  current_user_id uuid := (select auth.uid());
  request_status text;
begin
  if current_user_id is null or not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select r.status
  into request_status
  from public.project_deletion_requests r
  where r.id = input_request_id
  for update;

  if not found then
    return 'absent';
  end if;

  if request_status <> 'pending' then
    return 'refused';
  end if;

  update public.project_deletion_requests
  set status = 'rejected',
      resolved_at = now(),
      resolved_by = current_user_id,
      resolution_note = nullif(btrim(input_note), '')
  where id = input_request_id;

  return 'rejected';
end;
$$;

create or replace function public.admin_approve_project_deletion(input_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  request_row public.project_deletion_requests%rowtype;
  target_project public.projects%rowtype;
  backup_id uuid;
  snapshot_payload jsonb;
  estimate_payload jsonb;
  version_payload jsonb;
  estimate_document_payload jsonb;
  invoice_document_payload jsonb;
  closure_document_payload jsonb;
  deleted_project_count integer;
  deletion_time timestamptz := now();
begin
  if current_user_id is null or not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select r.*
  into request_row
  from public.project_deletion_requests r
  where r.id = input_request_id
  for update;

  if not found or request_row.status <> 'pending' or request_row.project_id is null then
    raise exception 'Deletion request is no longer pending' using errcode = 'P0001';
  end if;

  select p.*
  into target_project
  from public.projects p
  where p.id = request_row.project_id
  for update;

  if not found
     or target_project.client_project_id is distinct from request_row.client_project_id
     or target_project.created_by is distinct from request_row.project_owner_id then
    raise exception 'Project no longer matches the deletion request' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.estimates e
    where e.project_record_id = target_project.id
      and e.created_by is not null
      and e.created_by is distinct from request_row.project_owner_id
  ) then
    raise exception 'Project contains an estimate owned by another user' using errcode = 'P0001';
  end if;

  perform 1
  from public.estimates e
  where e.project_record_id = target_project.id
  for update;

  perform 1
  from public.estimate_versions v
  join public.estimates e on e.id = v.estimate_id
  where e.project_record_id = target_project.id
  for update of v;

  perform 1
  from public.estimate_documents d
  join public.estimates e on e.id = d.estimate_id
  where e.project_record_id = target_project.id
  for update of d;

  perform 1
  from public.invoice_documents d
  join public.estimates e on e.id = d.estimate_id
  where e.project_record_id = target_project.id
  for update of d;

  perform 1
  from public.closure_documents d
  join public.estimates e on e.id = d.estimate_id
  where e.project_record_id = target_project.id
  for update of d;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at, e.id), '[]'::jsonb)
  into estimate_payload
  from public.estimates e
  where e.project_record_id = target_project.id;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.estimate_id, v.version_number, v.id), '[]'::jsonb)
  into version_payload
  from public.estimate_versions v
  join public.estimates e on e.id = v.estimate_id
  where e.project_record_id = target_project.id;

  select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at, d.id), '[]'::jsonb)
  into estimate_document_payload
  from public.estimate_documents d
  join public.estimates e on e.id = d.estimate_id
  where e.project_record_id = target_project.id;

  select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at, d.id), '[]'::jsonb)
  into invoice_document_payload
  from public.invoice_documents d
  join public.estimates e on e.id = d.estimate_id
  where e.project_record_id = target_project.id;

  select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at, d.id), '[]'::jsonb)
  into closure_document_payload
  from public.closure_documents d
  join public.estimates e on e.id = d.estimate_id
  where e.project_record_id = target_project.id;

  snapshot_payload := jsonb_build_object(
    'version', 1,
    'projects', jsonb_build_array(to_jsonb(target_project)),
    'estimates', estimate_payload,
    'estimate_versions', version_payload,
    'estimate_documents', estimate_document_payload,
    'invoice_documents', invoice_document_payload,
    'closure_documents', closure_document_payload
  );

  if jsonb_array_length(snapshot_payload -> 'projects') <> 1
     or jsonb_typeof(snapshot_payload -> 'estimates') <> 'array'
     or jsonb_typeof(snapshot_payload -> 'estimate_versions') <> 'array'
     or jsonb_typeof(snapshot_payload -> 'estimate_documents') <> 'array'
     or jsonb_typeof(snapshot_payload -> 'invoice_documents') <> 'array'
     or jsonb_typeof(snapshot_payload -> 'closure_documents') <> 'array' then
    raise exception 'Could not create a complete project recovery snapshot' using errcode = 'P0001';
  end if;

  insert into public.deleted_project_backups (
    client_project_id,
    original_project_id,
    project_owner_id,
    request_id,
    snapshot_version,
    snapshot,
    status,
    deleted_at,
    deleted_by
  )
  values (
    target_project.client_project_id,
    target_project.id,
    request_row.project_owner_id,
    request_row.id,
    1,
    snapshot_payload,
    'deleted',
    deletion_time,
    current_user_id
  )
  returning id into backup_id;

  insert into public.deleted_projects (client_project_id, created_by, deleted_at)
  values (target_project.client_project_id, request_row.project_owner_id, deletion_time)
  on conflict (created_by, client_project_id)
  do update set deleted_at = excluded.deleted_at;

  insert into public.deleted_estimates (client_draft_id, created_by, deleted_at)
  select e.client_draft_id, request_row.project_owner_id, deletion_time
  from public.estimates e
  where e.project_record_id = target_project.id
    and e.client_draft_id is not null
  on conflict (created_by, client_draft_id)
  do update set deleted_at = excluded.deleted_at;

  delete from public.estimates e
  where e.project_record_id = target_project.id;

  delete from public.projects p
  where p.id = target_project.id;

  get diagnostics deleted_project_count = row_count;
  if deleted_project_count <> 1 then
    raise exception 'Project deletion did not remove exactly one project' using errcode = 'P0001';
  end if;

  update public.project_deletion_requests
  set status = 'approved',
      resolved_at = now(),
      resolved_by = current_user_id
  where id = request_row.id;

  return backup_id;
end;
$$;

create or replace function public.admin_restore_deleted_project(input_backup_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  backup_row public.deleted_project_backups%rowtype;
  restored_project public.projects%rowtype;
  restored_estimate public.estimates%rowtype;
  restored_version public.estimate_versions%rowtype;
  restored_estimate_document public.estimate_documents%rowtype;
  restored_invoice_document public.invoice_documents%rowtype;
  restored_closure_document public.closure_documents%rowtype;
  target_project_id uuid;
  target_owner_id uuid;
  target_client_project_id text;
  conflict_found boolean := false;
begin
  if current_user_id is null or not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select b.*
  into backup_row
  from public.deleted_project_backups b
  where b.id = input_backup_id
  for update;

  if not found then
    return 'absent';
  end if;

  if backup_row.status <> 'deleted' or backup_row.snapshot is null then
    return 'refused';
  end if;

  -- Parse and validate the complete snapshot before removing tombstones or inserting rows.
  -- Malformed backup payloads fail closed without changing any state.
  begin
    if backup_row.snapshot_version <> 1
       or jsonb_typeof(backup_row.snapshot) <> 'object'
       or jsonb_typeof(backup_row.snapshot -> 'projects') <> 'array'
       or jsonb_array_length(backup_row.snapshot -> 'projects') <> 1
       or jsonb_typeof(backup_row.snapshot -> 'estimates') <> 'array'
       or jsonb_typeof(backup_row.snapshot -> 'estimate_versions') <> 'array'
       or jsonb_typeof(backup_row.snapshot -> 'estimate_documents') <> 'array'
       or jsonb_typeof(backup_row.snapshot -> 'invoice_documents') <> 'array'
       or jsonb_typeof(backup_row.snapshot -> 'closure_documents') <> 'array' then
      return 'refused';
    end if;

    select *
    into restored_project
    from jsonb_populate_record(
      null::public.projects,
      backup_row.snapshot -> 'projects' -> 0
    );

    target_project_id := restored_project.id;
    target_owner_id := restored_project.created_by;
    target_client_project_id := restored_project.client_project_id;

    if target_project_id is null
       or target_owner_id is distinct from backup_row.project_owner_id
       or target_client_project_id is distinct from backup_row.client_project_id
       or backup_row.original_project_id is distinct from target_project_id then
      return 'refused';
    end if;

    for restored_estimate in
      select *
      from jsonb_populate_recordset(
        null::public.estimates,
        backup_row.snapshot -> 'estimates'
      )
    loop
      if restored_estimate.project_record_id is distinct from target_project_id
         or (restored_estimate.created_by is not null
             and restored_estimate.created_by is distinct from target_owner_id) then
        return 'refused';
      end if;

      if exists (select 1 from public.estimates e where e.id = restored_estimate.id)
         or (
           restored_estimate.client_draft_id is not null
           and exists (
             select 1
             from public.estimates e
             where e.client_draft_id = restored_estimate.client_draft_id
           )
         ) then
        conflict_found := true;
      end if;
    end loop;

    for restored_version in
      select *
      from jsonb_populate_recordset(
        null::public.estimate_versions,
        backup_row.snapshot -> 'estimate_versions'
      )
    loop
      if not exists (
        select 1
        from jsonb_array_elements(backup_row.snapshot -> 'estimates') e
        where e ->> 'id' = restored_version.estimate_id::text
      ) then
        return 'refused';
      end if;

      if exists (select 1 from public.estimate_versions v where v.id = restored_version.id)
         or exists (
           select 1
           from public.estimate_versions v
           where v.estimate_id = restored_version.estimate_id
             and v.version_number = restored_version.version_number
         ) then
        conflict_found := true;
      end if;
    end loop;

    for restored_estimate_document in
      select *
      from jsonb_populate_recordset(
        null::public.estimate_documents,
        backup_row.snapshot -> 'estimate_documents'
      )
    loop
      if not exists (
        select 1
        from jsonb_array_elements(backup_row.snapshot -> 'estimates') e
        where e ->> 'id' = restored_estimate_document.estimate_id::text
      ) then
        return 'refused';
      end if;

      if exists (
        select 1 from public.estimate_documents d where d.id = restored_estimate_document.id
      ) then
        conflict_found := true;
      end if;
    end loop;

    for restored_invoice_document in
      select *
      from jsonb_populate_recordset(
        null::public.invoice_documents,
        backup_row.snapshot -> 'invoice_documents'
      )
    loop
      if not exists (
        select 1
        from jsonb_array_elements(backup_row.snapshot -> 'estimates') e
        where e ->> 'id' = restored_invoice_document.estimate_id::text
      ) then
        return 'refused';
      end if;

      if exists (
        select 1 from public.invoice_documents d where d.id = restored_invoice_document.id
      ) then
        conflict_found := true;
      end if;
    end loop;

    for restored_closure_document in
      select *
      from jsonb_populate_recordset(
        null::public.closure_documents,
        backup_row.snapshot -> 'closure_documents'
      )
    loop
      if not exists (
        select 1
        from jsonb_array_elements(backup_row.snapshot -> 'estimates') e
        where e ->> 'id' = restored_closure_document.estimate_id::text
      ) then
        return 'refused';
      end if;

      if exists (
        select 1 from public.closure_documents d where d.id = restored_closure_document.id
      ) then
        conflict_found := true;
      end if;
    end loop;

    if exists (select 1 from public.projects p where p.id = target_project_id)
       or exists (
         select 1
         from public.projects p
         where p.client_project_id = target_client_project_id
       )
       or exists (
         select 1
         from public.deleted_projects d
         where d.created_by = target_owner_id
           and d.client_project_id = target_client_project_id
           and d.deleted_at > backup_row.deleted_at
       )
       or exists (
         select 1
         from public.deleted_estimates d
         join jsonb_array_elements(backup_row.snapshot -> 'estimates') e
           on e ->> 'client_draft_id' = d.client_draft_id
         where d.created_by = target_owner_id
           and d.deleted_at > backup_row.deleted_at
       ) then
      conflict_found := true;
    end if;

    if conflict_found then
      return 'conflict';
    end if;
  exception
    when others then
      return 'refused';
  end;

  -- Remove only tombstones created by this backup. The trigger boundary remains active
  -- for every other deleted project or estimate.
  delete from public.deleted_estimates d
  using jsonb_array_elements(backup_row.snapshot -> 'estimates') e
  where d.created_by = target_owner_id
    and d.client_draft_id = e ->> 'client_draft_id'
    and d.deleted_at <= backup_row.deleted_at;

  delete from public.deleted_projects d
  where d.created_by = target_owner_id
    and d.client_project_id = target_client_project_id
    and d.deleted_at <= backup_row.deleted_at;

  restored_project.status := 'archived'::public.project_status;
  restored_project.archived_at := now();
  restored_project.updated_at := now();
  insert into public.projects values (restored_project.*);

  for restored_estimate in
    select *
    from jsonb_populate_recordset(
      null::public.estimates,
      backup_row.snapshot -> 'estimates'
    )
  loop
    insert into public.estimates values (restored_estimate.*);
  end loop;

  for restored_version in
    select *
    from jsonb_populate_recordset(
      null::public.estimate_versions,
      backup_row.snapshot -> 'estimate_versions'
    )
  loop
    insert into public.estimate_versions values (restored_version.*);
  end loop;

  for restored_estimate_document in
    select *
    from jsonb_populate_recordset(
      null::public.estimate_documents,
      backup_row.snapshot -> 'estimate_documents'
    )
  loop
    insert into public.estimate_documents values (restored_estimate_document.*);
  end loop;

  for restored_invoice_document in
    select *
    from jsonb_populate_recordset(
      null::public.invoice_documents,
      backup_row.snapshot -> 'invoice_documents'
    )
  loop
    insert into public.invoice_documents values (restored_invoice_document.*);
  end loop;

  for restored_closure_document in
    select *
    from jsonb_populate_recordset(
      null::public.closure_documents,
      backup_row.snapshot -> 'closure_documents'
    )
  loop
    insert into public.closure_documents values (restored_closure_document.*);
  end loop;

  update public.deleted_project_backups
  set status = 'restored',
      restored_at = now(),
      restored_by = current_user_id
  where id = backup_row.id;

  return 'restored';
end;
$$;

create or replace function public.admin_purge_deleted_project(input_backup_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  backup_status text;
  backup_purge_after timestamptz;
begin
  if current_user_id is null or not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select b.status, b.purge_after
  into backup_status, backup_purge_after
  from public.deleted_project_backups b
  where b.id = input_backup_id
  for update;

  if not found then
    return 'absent';
  end if;

  if backup_status <> 'deleted' or now() < backup_purge_after then
    return 'refused';
  end if;

  update public.deleted_project_backups
  set status = 'purged',
      snapshot = null,
      purged_at = now(),
      purged_by = current_user_id
  where id = input_backup_id;

  return 'purged';
end;
$$;

revoke all on function public.request_project_deletion(text, text) from public, anon;
revoke all on function public.cancel_project_deletion(uuid) from public, anon;
revoke all on function public.admin_reject_project_deletion(uuid, text) from public, anon;
revoke all on function public.admin_approve_project_deletion(uuid) from public, anon;
revoke all on function public.admin_restore_deleted_project(uuid) from public, anon;
revoke all on function public.admin_purge_deleted_project(uuid) from public, anon;

grant execute on function public.request_project_deletion(text, text) to authenticated;
grant execute on function public.cancel_project_deletion(uuid) to authenticated;
grant execute on function public.admin_reject_project_deletion(uuid, text) to authenticated;
grant execute on function public.admin_approve_project_deletion(uuid) to authenticated;
grant execute on function public.admin_restore_deleted_project(uuid) to authenticated;
grant execute on function public.admin_purge_deleted_project(uuid) to authenticated;

notify pgrst, 'reload schema';
