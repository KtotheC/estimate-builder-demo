-- A customer can have more than one fiscal-year card active at a time.
--
-- Fiscal years overlap in real quoting: FY27 is still current for near-term events
-- while FY28 is already the card for events booked into next year. The PM picks the
-- card per estimate in the builder (the estimate then freezes its own snapshot, as
-- always). Design decision, superseding the original one-active rule.
--
-- Publishing therefore stops archiving the previous active card: it just makes the
-- draft active. Retiring a fiscal year becomes an explicit admin action (Archive),
-- which is now allowed on active cards too. Unpublish demotes an active card back to
-- draft without needing an archived sibling to restore.

drop index if exists public.price_book_versions_one_active;

create or replace function public.admin_publish_price_book_draft(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  target_version public.price_book_versions%rowtype;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select * into target_version
  from public.price_book_versions
  where id = version_id
  for update;

  if target_version.id is null or target_version.status is distinct from 'draft'::public.price_book_status then
    raise exception 'Only draft price book versions can be published';
  end if;

  -- Other fiscal-year cards stay active; retiring one is an explicit Archive.
  update public.price_book_versions
  set status = 'active'
  where id = version_id;

  return version_id;
end;
$$;

create or replace function public.admin_unpublish_price_book_version(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  target_version public.price_book_versions%rowtype;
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

  update public.price_book_versions
  set status = 'draft'
  where id = version_id;

  return version_id;
end;
$$;

create or replace function public.admin_archive_price_book_version(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  -- Draft or active; existing estimates keep pricing from their frozen snapshots.
  update public.price_book_versions
  set status = 'archived'
  where id = version_id
    and status <> 'archived';

  if not found then
    raise exception 'Price book version not found or already archived';
  end if;

  return version_id;
end;
$$;
