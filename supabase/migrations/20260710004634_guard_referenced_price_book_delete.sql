create or replace function public.admin_delete_price_book_version(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  referenced_estimate_count integer := 0;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select count(*)
  into referenced_estimate_count
  from public.estimates
  where price_book_version_id = version_id;

  if referenced_estimate_count = 1 then
    raise exception '1 estimate was quoted on this card - archive it instead';
  end if;

  if referenced_estimate_count > 1 then
    raise exception '% estimates were quoted on this card - archive it instead', referenced_estimate_count;
  end if;

  delete from public.price_book_versions
  where id = version_id
    and status <> 'active';

  if not found then
    raise exception 'Only draft or archived price book versions can be deleted';
  end if;

  return version_id;
end;
$$;

revoke all on function public.admin_delete_price_book_version(uuid) from public, anon;
grant execute on function public.admin_delete_price_book_version(uuid) to authenticated;
