do $$
begin
  create type public.project_status as enum ('active', 'archived');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  project_code text,
  name text not null,
  location text,
  market text not null default 'US' check (market in ('US', 'UK')),
  status public.project_status not null default 'active',
  start_date date,
  end_date date,
  client_vendor_id text,
  client_po_number text,
  created_by uuid references public.profiles(id) default auth.uid(),
  updated_by uuid references public.profiles(id) default auth.uid(),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects
  add column if not exists customer_id uuid references public.customers(id),
  add column if not exists project_code text,
  add column if not exists name text,
  add column if not exists location text,
  add column if not exists market text not null default 'US',
  add column if not exists status public.project_status not null default 'active',
  add column if not exists start_date date,
  add column if not exists end_date date,
  add column if not exists client_vendor_id text,
  add column if not exists client_po_number text,
  add column if not exists created_by uuid references public.profiles(id) default auth.uid(),
  add column if not exists updated_by uuid references public.profiles(id) default auth.uid(),
  add column if not exists archived_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.estimates
  add column if not exists project_record_id uuid references public.projects(id) on delete set null,
  add column if not exists option_name text;

create index if not exists projects_created_by_updated_at_idx
  on public.projects(created_by, updated_at desc);

create index if not exists projects_customer_status_idx
  on public.projects(customer_id, status);

create index if not exists projects_project_code_idx
  on public.projects(project_code)
  where project_code is not null;

create index if not exists estimates_project_record_id_idx
  on public.estimates(project_record_id);

drop trigger if exists projects_touch_updated_at on public.projects;
create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function app_private.touch_updated_at();

drop trigger if exists projects_set_actor_fields on public.projects;
create trigger projects_set_actor_fields
  before insert or update on public.projects
  for each row execute function app_private.set_estimate_actor_fields();

with grouped as (
  select
    e.customer_id,
    nullif(e.project_id, '') as project_code,
    coalesce(nullif(e.project_name, ''), 'Imported project') as name,
    nullif(e.project_location, '') as location,
    coalesce(nullif(e.estimate ->> 'market', ''), 'US') as market,
    e.start_date,
    e.end_date,
    nullif(e.estimate ->> 'clientVendorId', '') as client_vendor_id,
    nullif(e.estimate ->> 'clientPoNumber', '') as client_po_number,
    e.created_by,
    e.updated_by,
    min(e.created_at) as created_at,
    max(e.updated_at) as updated_at
  from public.estimates e
  where e.project_record_id is null
  group by
    e.customer_id,
    nullif(e.project_id, ''),
    coalesce(nullif(e.project_name, ''), 'Imported project'),
    nullif(e.project_location, ''),
    coalesce(nullif(e.estimate ->> 'market', ''), 'US'),
    e.start_date,
    e.end_date,
    nullif(e.estimate ->> 'clientVendorId', ''),
    nullif(e.estimate ->> 'clientPoNumber', ''),
    e.created_by,
    e.updated_by
)
insert into public.projects (
  customer_id,
  project_code,
  name,
  location,
  market,
  start_date,
  end_date,
  client_vendor_id,
  client_po_number,
  created_by,
  updated_by,
  created_at,
  updated_at
)
select
  customer_id,
  project_code,
  name,
  location,
  case when market in ('US', 'UK') then market else 'US' end,
  start_date,
  end_date,
  client_vendor_id,
  client_po_number,
  created_by,
  updated_by,
  created_at,
  updated_at
from grouped;

update public.estimates e
set project_record_id = p.id
from public.projects p
where e.project_record_id is null
  and p.customer_id = e.customer_id
  and coalesce(p.project_code, '') = coalesce(nullif(e.project_id, ''), '')
  and p.name = coalesce(nullif(e.project_name, ''), 'Imported project')
  and coalesce(p.location, '') = coalesce(nullif(e.project_location, ''), '')
  and coalesce(p.start_date, date '0001-01-01') = coalesce(e.start_date, date '0001-01-01')
  and coalesce(p.end_date, date '0001-01-01') = coalesce(e.end_date, date '0001-01-01')
  and coalesce(p.created_by, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(e.created_by, '00000000-0000-0000-0000-000000000000'::uuid);

with numbered as (
  select
    id,
    row_number() over (partition by project_record_id order by created_at, id) as option_number
  from public.estimates
  where option_name is null
)
update public.estimates e
set option_name = 'Option ' || chr(64 + least(numbered.option_number, 26)::int)
from numbered
where numbered.id = e.id;

alter table public.projects enable row level security;

grant select, insert, update on public.projects to authenticated;
grant select, insert, update, delete on public.estimates to authenticated;

drop policy if exists "admins manage projects" on public.projects;
drop policy if exists "estimators read own projects" on public.projects;
drop policy if exists "estimators create own projects" on public.projects;
drop policy if exists "estimators update own projects" on public.projects;

create policy "admins manage projects"
  on public.projects for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read own projects"
  on public.projects for select
  to authenticated
  using ((select auth.uid()) is not null and created_by = (select auth.uid()));

create policy "estimators create own projects"
  on public.projects for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and status in ('active', 'archived')
  );

create policy "estimators update own projects"
  on public.projects for update
  to authenticated
  using ((select auth.uid()) is not null and created_by = (select auth.uid()))
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and status in ('active', 'archived')
  );

drop policy if exists "estimators create estimates from active pricing" on public.estimates;
drop policy if exists "estimators create own estimate options" on public.estimates;

create policy "estimators create own estimate options"
  on public.estimates for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and jsonb_typeof(pricing_snapshot) = 'object'
    and (
      project_record_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = estimates.project_record_id
          and p.created_by = (select auth.uid())
      )
    )
  );

create or replace function public.admin_create_customer_with_initial_draft(input jsonb)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  new_customer_id uuid;
  new_price_book_id uuid;
  new_version_id uuid;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  insert into public.customers (
    name,
    billing_contact,
    billing_email,
    billing_address,
    default_location,
    notes
  )
  values (
    input #>> '{customer,name}',
    input #>> '{customer,billingContact}',
    input #>> '{customer,billingEmail}',
    input #>> '{customer,billingAddress}',
    input #>> '{customer,defaultLocation}',
    input #>> '{customer,notes}'
  )
  returning id into new_customer_id;

  insert into public.price_books (customer_id, name)
  values (new_customer_id, input #>> '{priceBook,name}')
  returning id into new_price_book_id;

  insert into public.price_book_versions (
    price_book_id,
    version_number,
    status,
    effective_date,
    notes,
    rules
  )
  values (
    new_price_book_id,
    coalesce((input #>> '{priceBook,versionNumber}')::integer, 1),
    'draft',
    nullif(input #>> '{priceBook,effectiveDate}', '')::date,
    input #>> '{priceBook,notes}',
    coalesce(input #> '{priceBook,rules}', '{}'::jsonb)
  )
  returning id into new_version_id;

  perform public.admin_save_price_book_draft(
    jsonb_build_object(
      'versionId', new_version_id,
      'effectiveDate', input #>> '{priceBook,effectiveDate}',
      'notes', input #>> '{priceBook,notes}',
      'rules', coalesce(input #> '{priceBook,rules}', '{}'::jsonb),
      'roleRates', coalesce(input -> 'roleRates', '[]'::jsonb),
      'equipmentRates', coalesce(input -> 'equipmentRates', '[]'::jsonb),
      'expensePolicies', coalesce(input -> 'expensePolicies', '[]'::jsonb),
      'taxPolicy', input -> 'taxPolicy'
    )
  );

  return new_version_id;
end;
$$;

create or replace function public.admin_draft_price_book_from_active(active_version_id uuid, draft_name text default null)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  active_version public.price_book_versions%rowtype;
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
    active_version.version_number + 1,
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

  if target_status is distinct from 'draft'::public.price_book_status then
    raise exception 'Only draft price book versions can be saved';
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

  update public.price_book_versions
  set status = 'archived'
  where price_book_id = target_version.price_book_id
    and status = 'active';

  update public.price_book_versions
  set status = 'active'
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

  update public.price_book_versions
  set status = 'archived'
  where id = version_id
    and status <> 'active';

  if not found then
    raise exception 'Only draft or archived price book versions can be archived';
  end if;

  return version_id;
end;
$$;

create or replace function public.admin_delete_price_book_version(version_id uuid)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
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

revoke all on function public.admin_create_customer_with_initial_draft(jsonb) from public, anon;
revoke all on function public.admin_draft_price_book_from_active(uuid, text) from public, anon;
revoke all on function public.admin_save_price_book_draft(jsonb) from public, anon;
revoke all on function public.admin_publish_price_book_draft(uuid) from public, anon;
revoke all on function public.admin_archive_price_book_version(uuid) from public, anon;
revoke all on function public.admin_delete_price_book_version(uuid) from public, anon;

grant execute on function public.admin_create_customer_with_initial_draft(jsonb) to authenticated;
grant execute on function public.admin_draft_price_book_from_active(uuid, text) to authenticated;
grant execute on function public.admin_save_price_book_draft(jsonb) to authenticated;
grant execute on function public.admin_publish_price_book_draft(uuid) to authenticated;
grant execute on function public.admin_archive_price_book_version(uuid) to authenticated;
grant execute on function public.admin_delete_price_book_version(uuid) to authenticated;
