create table if not exists public.deleted_estimates (
  id uuid primary key default gen_random_uuid(),
  client_draft_id text not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (created_by, client_draft_id)
);

create index if not exists deleted_estimates_created_by_deleted_at_idx
  on public.deleted_estimates(created_by, deleted_at desc);

alter table public.deleted_estimates enable row level security;

grant select, insert, update, delete on public.deleted_estimates to authenticated;

drop policy if exists "admins manage deleted estimate tombstones" on public.deleted_estimates;
drop policy if exists "estimators read own deleted estimate tombstones" on public.deleted_estimates;
drop policy if exists "estimators create own deleted estimate tombstones" on public.deleted_estimates;
drop policy if exists "estimators update own deleted estimate tombstones" on public.deleted_estimates;

create policy "admins manage deleted estimate tombstones"
  on public.deleted_estimates for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read own deleted estimate tombstones"
  on public.deleted_estimates for select
  to authenticated
  using ((select auth.uid()) is not null and created_by = (select auth.uid()));

create policy "estimators create own deleted estimate tombstones"
  on public.deleted_estimates for insert
  to authenticated
  with check ((select auth.uid()) is not null and created_by = (select auth.uid()));

create policy "estimators update own deleted estimate tombstones"
  on public.deleted_estimates for update
  to authenticated
  using ((select auth.uid()) is not null and created_by = (select auth.uid()))
  with check ((select auth.uid()) is not null and created_by = (select auth.uid()));

create or replace function public.delete_estimate_with_tombstone(input_client_draft_id text)
returns text
language plpgsql
set search_path = public
as $$
declare
  current_user_id uuid := (select auth.uid());
  deleted_count integer := 0;
  existing_count integer := 0;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.estimates
  where client_draft_id = input_client_draft_id
    and created_by = current_user_id;

  get diagnostics deleted_count = row_count;

  if deleted_count > 0 then
    insert into public.deleted_estimates (client_draft_id, created_by, deleted_at)
    values (input_client_draft_id, current_user_id, now())
    on conflict (created_by, client_draft_id)
    do update set deleted_at = excluded.deleted_at;

    return 'deleted';
  end if;

  select count(*)
  into existing_count
  from public.estimates
  where client_draft_id = input_client_draft_id
    and created_by = current_user_id;

  if existing_count > 0 then
    return 'refused';
  end if;

  insert into public.deleted_estimates (client_draft_id, created_by, deleted_at)
  values (input_client_draft_id, current_user_id, now())
  on conflict (created_by, client_draft_id)
  do update set deleted_at = excluded.deleted_at;

  return 'absent';
end;
$$;

revoke all on function public.delete_estimate_with_tombstone(text) from public, anon;
grant execute on function public.delete_estimate_with_tombstone(text) to authenticated;
