alter table public.equipment_rates
  drop constraint if exists equipment_rates_asset_owner_check;

update public.equipment_rates
set asset_owner = 'customer'
where asset_owner = 'acme-events';

alter table public.equipment_rates
  add constraint equipment_rates_asset_owner_check
  check (asset_owner in ('vendor', 'customer'));

-- Preserve the existing Acme Events feature state while making future cards opt-in.
update public.price_book_versions as version
set rules = jsonb_set(coalesce(version.rules, '{}'::jsonb), '{customerOwnedEquipmentEnabled}', 'true'::jsonb, true)
where exists (
    select 1
    from public.equipment_rates as equipment
    where equipment.price_book_version_id = version.id
      and equipment.asset_owner = 'customer'
  )
  or exists (
    select 1
    from public.price_books as book
    join public.customers as customer on customer.id = book.customer_id
    where book.id = version.price_book_id
      and lower(btrim(customer.name)) = 'acme-events'
  );

update public.price_book_versions as version
set rules = jsonb_set(
  version.rules,
  '{marketPricing,UK,rules,customerOwnedEquipmentEnabled}',
  'true'::jsonb,
  true
)
where jsonb_typeof(version.rules #> '{marketPricing,UK}') = 'object'
  and exists (
    select 1
    from public.price_books as book
    join public.customers as customer on customer.id = book.customer_id
    where book.id = version.price_book_id
      and lower(btrim(customer.name)) = 'acme-events'
  );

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

  insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order, category, asset_owner)
  select new_version_id, name, unit_price, sort_order, category, asset_owner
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

create or replace function public.admin_save_price_book_draft(input jsonb)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  target_version_id uuid := (input ->> 'versionId')::uuid;
  target_status public.price_book_status;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  select status into target_status
  from public.price_book_versions
  where id = target_version_id;

  if target_status is null or target_status not in ('draft'::public.price_book_status, 'active'::public.price_book_status) then
    raise exception 'Only draft or active price book versions can be saved';
  end if;

  update public.price_book_versions
  set
    effective_date = nullif(input ->> 'effectiveDate', '')::date,
    notes = input ->> 'notes',
    rules = coalesce(input -> 'rules', '{}'::jsonb)
  where id = target_version_id;

  delete from public.role_rates where price_book_version_id = target_version_id;
  insert into public.role_rates (price_book_version_id, title, category, tr_rate, os_rate, sort_order)
  select
    target_version_id,
    rows.title,
    coalesce(rows.category, 'Onsite Day Rates'),
    coalesce(rows."trRate", 0),
    coalesce(rows."osRate", coalesce(rows."trRate", 0)),
    coalesce(rows."sortOrder", 0)
  from jsonb_to_recordset(coalesce(input -> 'roleRates', '[]'::jsonb)) as rows(
    title text,
    category text,
    "trRate" numeric,
    "osRate" numeric,
    "sortOrder" integer
  );

  delete from public.equipment_rates where price_book_version_id = target_version_id;
  insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order, category, asset_owner)
  select
    target_version_id,
    rows.name,
    coalesce(rows."unitPrice", 0),
    coalesce(rows."sortOrder", 0),
    coalesce(nullif(btrim(rows.category), ''), 'Other rentals'),
    case when rows."assetOwner" in ('customer', 'acme-events') then 'customer' else 'vendor' end
  from jsonb_to_recordset(coalesce(input -> 'equipmentRates', '[]'::jsonb)) as rows(
    name text,
    "unitPrice" numeric,
    "sortOrder" integer,
    category text,
    "assetOwner" text
  );

  delete from public.expense_policies where price_book_version_id = target_version_id;
  insert into public.expense_policies (price_book_version_id, name, basis, rate, sort_order)
  select
    target_version_id,
    rows.name,
    coalesce(rows.basis, 'perPerson'),
    coalesce(rows.rate, 0),
    coalesce(rows."sortOrder", 0)
  from jsonb_to_recordset(coalesce(input -> 'expensePolicies', '[]'::jsonb)) as rows(
    name text,
    basis text,
    rate numeric,
    "sortOrder" integer
  );

  delete from public.tax_policies where price_book_version_id = target_version_id;
  if jsonb_typeof(input -> 'taxPolicy') = 'object' then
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
    values (
      target_version_id,
      input #>> '{taxPolicy,locationLabel}',
      coalesce((input #>> '{taxPolicy,boRate}')::numeric, 0),
      coalesce((input #>> '{taxPolicy,boLabor}')::boolean, false),
      coalesce((input #>> '{taxPolicy,boLogistics}')::boolean, true),
      coalesce((input #>> '{taxPolicy,boEquipment}')::boolean, false),
      coalesce((input #>> '{taxPolicy,boShipping}')::boolean, false),
      coalesce((input #>> '{taxPolicy,equipmentTaxRate}')::numeric, 0)
    );
  end if;

  return target_version_id;
end;
$$;
