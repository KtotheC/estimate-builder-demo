-- PM estimate-library access.
--
-- All admins and PMs/estimators may read project estimate records for lookup,
-- forecasting, and handoff visibility. Write policies remain owner/admin-only in
-- the existing insert/update/delete policies.

create or replace function app_private.can_read_estimate_library()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin', 'estimator')
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role in ('admin', 'estimator')
    );
$$;

grant execute on function app_private.can_read_estimate_library() to authenticated;

drop policy if exists "profiles are visible to self and admins" on public.profiles;
drop policy if exists "app users read profiles" on public.profiles;
create policy "app users read profiles"
  on public.profiles for select
  to authenticated
  using (app_private.can_read_estimate_library());

drop policy if exists "estimators read own projects" on public.projects;
drop policy if exists "app users read projects" on public.projects;
create policy "app users read projects"
  on public.projects for select
  to authenticated
  using (app_private.can_read_estimate_library());

drop policy if exists "estimators read own estimates" on public.estimates;
drop policy if exists "app users read estimates" on public.estimates;
create policy "app users read estimates"
  on public.estimates for select
  to authenticated
  using (app_private.can_read_estimate_library());

drop policy if exists "estimators read own estimate versions" on public.estimate_versions;
drop policy if exists "app users read estimate versions" on public.estimate_versions;
create policy "app users read estimate versions"
  on public.estimate_versions for select
  to authenticated
  using (
    app_private.can_read_estimate_library()
    and exists (
      select 1
      from public.estimates e
      where e.id = estimate_versions.estimate_id
    )
  );
