-- With several fiscal years active at once, "Draft from active" broke: it numbered the
-- new draft source.version_number + 1, so drafting while FY27 and FY28 both exist tried
-- to create a second FY28 and hit unique (price_book_id, version_number). Number new
-- drafts past the whole book instead — cloning FY27 or FY28 while both exist creates
-- FY29 either way; the source card only decides which rates are copied.

create or replace function public.admin_draft_price_book_from_active(active_version_id uuid, draft_name text default null)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  active_version public.price_book_versions%rowtype;
  next_version_number integer;
  new_version_id uuid;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select * into active_version
  from public.price_book_versions
  where id = active_version_id
    and status = 'active';

  if active_version.id is null then
    raise exception 'Active price book version not found';
  end if;

  select coalesce(max(version_number), 0) + 1 into next_version_number
  from public.price_book_versions
  where price_book_id = active_version.price_book_id;

  insert into public.price_book_versions (
    price_book_id,
    version_number,
    status,
    effective_date,
    notes,
    rules
  )
  values (
    active_version.price_book_id,
    next_version_number,
    'draft',
    active_version.effective_date,
    coalesce(draft_name, 'Draft from active'),
    active_version.rules
  )
  returning id into new_version_id;

  insert into public.role_rates (price_book_version_id, title, category, tr_rate, os_rate, sort_order)
  select new_version_id, title, category, tr_rate, os_rate, sort_order
  from public.role_rates
  where price_book_version_id = active_version_id;

  insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order)
  select new_version_id, name, unit_price, sort_order
  from public.equipment_rates
  where price_book_version_id = active_version_id;

  insert into public.expense_policies (price_book_version_id, name, basis, rate, sort_order)
  select new_version_id, name, basis, rate, sort_order
  from public.expense_policies
  where price_book_version_id = active_version_id;

  insert into public.tax_policies (
    price_book_version_id,
    location_label,
    bo_rate,
    bo_labor,
    bo_logistics,
    bo_equipment,
    bo_shipping,
    equipment_tax_rate
  )
  select
    new_version_id,
    location_label,
    bo_rate,
    bo_labor,
    bo_logistics,
    bo_equipment,
    bo_shipping,
    equipment_tax_rate
  from public.tax_policies
  where price_book_version_id = active_version_id;

  return new_version_id;
end;
$$;
