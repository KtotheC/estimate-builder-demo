-- Retire the legacy estimator-facing hard delete. During the expand/contract
-- rollout, old clients fail closed instead of bypassing deletion approval.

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

  raise exception 'Direct project deletion is retired; request admin approval first'
    using errcode = '42501';
end;
$$;

revoke all on function public.delete_project_with_tombstones(text) from public, anon;
grant execute on function public.delete_project_with_tombstones(text) to authenticated;

notify pgrst, 'reload schema';
