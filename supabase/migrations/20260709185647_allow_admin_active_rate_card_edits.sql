create or replace function app_private.ensure_draft_price_book_version()
returns trigger
language plpgsql
as $$
declare
  target_version_id uuid;
  target_status public.price_book_status;
begin
  target_version_id = coalesce(new.price_book_version_id, old.price_book_version_id);

  select status into target_status
  from public.price_book_versions
  where id = target_version_id;

  if target_status is null or target_status not in ('draft'::public.price_book_status, 'active'::public.price_book_status) then
    raise exception 'Only draft or active price book versions can be modified';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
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
  insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order)
  select
    target_version_id,
    rows.name,
    coalesce(rows."unitPrice", 0),
    coalesce(rows."sortOrder", 0)
  from jsonb_to_recordset(coalesce(input -> 'equipmentRates', '[]'::jsonb)) as rows(
    name text,
    "unitPrice" numeric,
    "sortOrder" integer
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

create or replace function app_private.ensure_draft_rate_matrix_version()
returns trigger
language plpgsql
as $$
declare
  target_version_id uuid;
  target_status public.price_book_status;
begin
  target_version_id = coalesce(new.price_book_version_id, old.price_book_version_id);

  select status into target_status
  from public.price_book_versions
  where id = target_version_id;

  if target_status is null or target_status not in ('draft'::public.price_book_status, 'active'::public.price_book_status) then
    raise exception 'Only draft or active price book versions can be modified';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;
