-- Restore lands archived rate cards as draft, not active: prior status is not stored,
-- so restore-to-active let a never-published draft skip Publish entirely. Publish stays
-- the only path to active.
create or replace function public.admin_restore_price_book_version(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  update public.price_book_versions
  set status = 'draft'
  where id = version_id
    and status = 'archived';

  if not found then
    raise exception 'Price book version not found or not archived';
  end if;

  return version_id;
end;
$$;

revoke all on function public.admin_restore_price_book_version(uuid) from public, anon;
grant execute on function public.admin_restore_price_book_version(uuid) to authenticated;
