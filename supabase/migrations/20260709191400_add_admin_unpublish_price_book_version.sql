create or replace function public.admin_unpublish_price_book_version(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  target_version public.price_book_versions%rowtype;
  restore_version_id uuid;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select * into target_version
  from public.price_book_versions
  where id = version_id
  for update;

  if target_version.id is null or target_version.status is distinct from 'active'::public.price_book_status then
    raise exception 'Only active price book versions can be unpublished';
  end if;

  select id into restore_version_id
  from public.price_book_versions
  where price_book_id = target_version.price_book_id
    and id <> version_id
    and status = 'archived'
  order by version_number desc, updated_at desc
  limit 1
  for update;

  if restore_version_id is null then
    raise exception 'No archived price book version is available to restore';
  end if;

  update public.price_book_versions
  set status = 'draft'
  where id = version_id;

  update public.price_book_versions
  set status = 'active'
  where id = restore_version_id;

  return version_id;
end;
$$;

revoke all on function public.admin_unpublish_price_book_version(uuid) from public, anon;
grant execute on function public.admin_unpublish_price_book_version(uuid) to authenticated;
