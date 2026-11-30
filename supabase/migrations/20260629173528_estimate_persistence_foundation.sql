alter type public.estimate_status add value if not exists 'review';

alter table public.price_book_versions
  add column if not exists rules jsonb not null default '{}'::jsonb;

alter table public.estimates
  add column if not exists client_draft_id text,
  add column if not exists project_id text,
  add column if not exists project_name text,
  add column if not exists project_location text,
  add column if not exists start_date date,
  add column if not exists end_date date,
  add column if not exists quote_created date,
  add column if not exists totals_snapshot jsonb not null default '{}'::jsonb;

alter table public.estimates
  alter column created_by set default auth.uid(),
  alter column updated_by set default auth.uid();

alter table public.estimate_documents
  alter column created_by set default auth.uid();

alter table public.invoice_documents
  alter column created_by set default auth.uid();

alter table public.closure_documents
  alter column created_by set default auth.uid();

create table if not exists public.estimate_versions (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  label text,
  status public.estimate_status not null default 'draft',
  estimate_snapshot jsonb not null,
  pricing_snapshot jsonb not null,
  totals_snapshot jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (estimate_id, version_number),
  check (jsonb_typeof(estimate_snapshot) = 'object'),
  check (jsonb_typeof(pricing_snapshot) = 'object'),
  check (jsonb_typeof(totals_snapshot) = 'object')
);

create index if not exists estimates_created_by_updated_at_idx
  on public.estimates(created_by, updated_at desc);

create index if not exists estimates_project_id_idx
  on public.estimates(project_id);

create index if not exists estimates_client_draft_id_idx
  on public.estimates(client_draft_id)
  where client_draft_id is not null;

create index if not exists estimate_versions_estimate_id_version_idx
  on public.estimate_versions(estimate_id, version_number desc);

create or replace function app_private.set_estimate_actor_fields()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by = coalesce(new.created_by, auth.uid());
  end if;

  new.updated_by = coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

drop trigger if exists estimates_set_actor_fields on public.estimates;
create trigger estimates_set_actor_fields
  before insert or update on public.estimates
  for each row execute function app_private.set_estimate_actor_fields();

create or replace function app_private.prevent_estimate_version_update()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Estimate versions are immutable. Create a new version instead.';
end;
$$;

drop trigger if exists estimate_versions_are_immutable on public.estimate_versions;
create trigger estimate_versions_are_immutable
  before update on public.estimate_versions
  for each row execute function app_private.prevent_estimate_version_update();

alter table public.estimate_versions enable row level security;

grant select, insert, delete on public.estimate_versions to authenticated;

drop policy if exists "profiles are visible to self and admins" on public.profiles;
drop policy if exists "admins update profiles" on public.profiles;
drop policy if exists "admins manage customers" on public.customers;
drop policy if exists "estimators read customers" on public.customers;
drop policy if exists "admins manage price books" on public.price_books;
drop policy if exists "estimators read price books" on public.price_books;
drop policy if exists "admins manage price book versions" on public.price_book_versions;
drop policy if exists "estimators read active price book versions" on public.price_book_versions;
drop policy if exists "admins manage role rates" on public.role_rates;
drop policy if exists "estimators read active role rates" on public.role_rates;
drop policy if exists "admins manage equipment rates" on public.equipment_rates;
drop policy if exists "estimators read active equipment rates" on public.equipment_rates;
drop policy if exists "admins manage expense policies" on public.expense_policies;
drop policy if exists "estimators read active expense policies" on public.expense_policies;
drop policy if exists "admins manage tax policies" on public.tax_policies;
drop policy if exists "estimators read active tax policies" on public.tax_policies;
drop policy if exists "authenticated users manage estimates" on public.estimates;
drop policy if exists "authenticated users manage estimate documents" on public.estimate_documents;
drop policy if exists "authenticated users manage invoice documents" on public.invoice_documents;
drop policy if exists "authenticated users manage closure documents" on public.closure_documents;
drop policy if exists "admins manage rate roles" on public.rate_roles;
drop policy if exists "estimators read active rate roles" on public.rate_roles;
drop policy if exists "admins manage rate service codes" on public.rate_service_codes;
drop policy if exists "estimators read active rate service codes" on public.rate_service_codes;
drop policy if exists "admins manage role rate matrix" on public.role_rate_matrix;
drop policy if exists "estimators read active role rate matrix" on public.role_rate_matrix;

create policy "profiles are visible to self and admins"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or app_private.is_admin());

create policy "admins update profiles"
  on public.profiles for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "admins manage customers"
  on public.customers for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read customers"
  on public.customers for select
  to authenticated
  using (true);

create policy "admins manage price books"
  on public.price_books for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active price books"
  on public.price_books for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1
      from public.price_book_versions v
      where v.price_book_id = price_books.id
        and v.status = 'active'
    )
  );

create policy "admins manage price book versions"
  on public.price_book_versions for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active price book versions"
  on public.price_book_versions for select
  to authenticated
  using (app_private.is_admin() or status = 'active');

create policy "admins manage role rates"
  on public.role_rates for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active role rates"
  on public.role_rates for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = role_rates.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage equipment rates"
  on public.equipment_rates for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active equipment rates"
  on public.equipment_rates for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = equipment_rates.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage expense policies"
  on public.expense_policies for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active expense policies"
  on public.expense_policies for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = expense_policies.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage tax policies"
  on public.tax_policies for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active tax policies"
  on public.tax_policies for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = tax_policies.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage estimates"
  on public.estimates for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read own estimates"
  on public.estimates for select
  to authenticated
  using ((select auth.uid()) is not null and created_by = (select auth.uid()));

create policy "estimators create estimates from active pricing"
  on public.estimates for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and jsonb_typeof(pricing_snapshot) = 'object'
    and exists (
      select 1
      from public.price_book_versions v
      where v.id = estimates.price_book_version_id
        and v.status = 'active'
    )
  );

create policy "estimators update own draft estimates"
  on public.estimates for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and status::text in ('draft', 'review')
  )
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and status::text in ('draft', 'review')
    and jsonb_typeof(pricing_snapshot) = 'object'
  );

create policy "estimators delete own draft estimates"
  on public.estimates for delete
  to authenticated
  using (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and status = 'draft'
  );

create policy "admins manage estimate versions"
  on public.estimate_versions for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read own estimate versions"
  on public.estimate_versions for select
  to authenticated
  using (
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.estimates e
      where e.id = estimate_versions.estimate_id
        and e.created_by = (select auth.uid())
    )
  );

create policy "estimators create own estimate versions"
  on public.estimate_versions for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and exists (
      select 1
      from public.estimates e
      where e.id = estimate_versions.estimate_id
        and e.created_by = (select auth.uid())
    )
  );

create policy "admins manage estimate documents"
  on public.estimate_documents for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators manage own estimate documents"
  on public.estimate_documents for all
  to authenticated
  using (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.estimates e
      where e.id = estimate_documents.estimate_id
        and e.created_by = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.estimates e
      where e.id = estimate_documents.estimate_id
        and e.created_by = (select auth.uid())
    )
  );

create policy "admins manage invoice documents"
  on public.invoice_documents for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators manage own invoice documents"
  on public.invoice_documents for all
  to authenticated
  using (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.estimates e
      where e.id = invoice_documents.estimate_id
        and e.created_by = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.estimates e
      where e.id = invoice_documents.estimate_id
        and e.created_by = (select auth.uid())
    )
  );

create policy "admins manage closure documents"
  on public.closure_documents for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators manage own closure documents"
  on public.closure_documents for all
  to authenticated
  using (
    (select auth.uid()) is not null
    and exists (
      select 1 from public.estimates e
      where e.id = closure_documents.estimate_id
        and e.created_by = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.estimates e
      where e.id = closure_documents.estimate_id
        and e.created_by = (select auth.uid())
    )
  );

create policy "admins manage rate roles"
  on public.rate_roles for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active rate roles"
  on public.rate_roles for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = rate_roles.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage rate service codes"
  on public.rate_service_codes for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active rate service codes"
  on public.rate_service_codes for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = rate_service_codes.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage role rate matrix"
  on public.role_rate_matrix for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active role rate matrix"
  on public.role_rate_matrix for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = role_rate_matrix.price_book_version_id and v.status = 'active'
    )
  );

do $$
declare
  demo_customer_id uuid;
  demo_price_book_id uuid;
  demo_version_id uuid;
begin
  select id
    into demo_customer_id
  from public.customers
  where lower(name) = 'acme-events'
  order by created_at
  limit 1;

  if demo_customer_id is null then
    insert into public.customers (name, default_location, notes)
    values ('Acme Events', 'US', 'Seed customer for Acme Events FY27 estimating.')
    returning id into demo_customer_id;
  end if;

  insert into public.price_books (customer_id, name)
  values (demo_customer_id, 'ACME FY27 US')
  on conflict (customer_id, name) do update set updated_at = now()
  returning id into demo_price_book_id;

  if demo_price_book_id is null then
    select id
      into demo_price_book_id
    from public.price_books
    where customer_id = demo_customer_id
      and name = 'ACME FY27 US';
  end if;

  select id
    into demo_version_id
  from public.price_book_versions
  where price_book_id = demo_price_book_id
    and status = 'active'
  order by version_number desc
  limit 1;

  if demo_version_id is null then
    insert into public.price_book_versions (
      price_book_id,
      version_number,
      status,
      effective_date,
      notes,
      rules
    )
    values (
      demo_price_book_id,
      27,
      'draft',
      date '2026-07-01',
      'Seeded Acme Events FY27 US rate card.',
      '{
        "currency": "USD",
        "planningRates": { "pre": 1000, "pm": 900, "inv": 850, "recon": 850 },
        "suppliesRate": 0.045,
        "expenseTaxRate": 0.015
      }'::jsonb
    )
    returning id into demo_version_id;

    insert into public.role_rates (price_book_version_id, title, category, tr_rate, os_rate, sort_order)
    values
      (demo_version_id, 'Technician', 'technical_support', 800, 800, 10),
      (demo_version_id, 'Lead Technician', 'technical_support', 950, 950, 20),
      (demo_version_id, 'Network Technician', 'technical_support', 900, 900, 30),
      (demo_version_id, 'Network Lead', 'technical_support', 1000, 1000, 40),
      (demo_version_id, 'VIP Support Technician', 'technical_support', 900, 900, 50),
      (demo_version_id, 'VIP Support Lead', 'technical_support', 1000, 1000, 60),
      (demo_version_id, 'Project Manager', 'project_management', 1100, 1100, 70);

    insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order)
    values
      (demo_version_id, 'Color Printer (11x17)', 650, 10),
      (demo_version_id, 'Wi-Fi Access Point', 400, 20),
      (demo_version_id, '10-port Switch', 120, 30),
      (demo_version_id, '24-port Switch', 260, 40),
      (demo_version_id, '48-port Switch', 300, 50),
      (demo_version_id, 'Fibre Aggregation Switch', 450, 60),
      (demo_version_id, 'Copper Aggregation Switch', 300, 70),
      (demo_version_id, 'Server Rack (Large)', 24000, 80),
      (demo_version_id, 'Server Rack (Medium)', 16000, 90),
      (demo_version_id, 'Server Rack (Small)', 12000, 100),
      (demo_version_id, 'Edge Rack (Large)', 6000, 110),
      (demo_version_id, 'Edge Rack (Small)', 3500, 120),
      (demo_version_id, 'Wi-Fi Controller', 2500, 130),
      (demo_version_id, 'Firewall Kit', 3000, 140),
      (demo_version_id, 'SD-WAN Appliance Pair', 2800, 150),
      (demo_version_id, 'SD-WAN Appliance (Medium)', 900, 160),
      (demo_version_id, 'SD-WAN Appliance (Small)', 450, 170),
      (demo_version_id, 'Branch Router', 200, 180),
      (demo_version_id, 'Branch Router (Wi-Fi)', 200, 190),
      (demo_version_id, 'Streaming Encoder Kit', 6500, 200),
      (demo_version_id, 'Stackable Switch Rental', 700, 210);

    insert into public.expense_policies (price_book_version_id, name, basis, rate, sort_order)
    values
      (demo_version_id, 'Transportation', 'perPerson', 700, 10),
      (demo_version_id, 'Meals', 'perDay', 65, 20),
      (demo_version_id, 'Lodging', 'perNight', 180, 30),
      (demo_version_id, 'Misc', 'perPerson', 0, 40);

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
    values (demo_version_id, 'US default', 0.015, false, true, false, false, 0);

    insert into public.rate_roles (price_book_version_id, role_key, title, group_name, sort_order)
    values
      (demo_version_id, 'technician', 'Technician', 'technical', 10),
      (demo_version_id, 'lead-technician', 'Lead Technician', 'technical', 20),
      (demo_version_id, 'network-technician', 'Network Technician', 'network', 30),
      (demo_version_id, 'network-lead', 'Network Lead', 'network', 40),
      (demo_version_id, 'exec-tier-technician', 'VIP Support Technician', 'executive', 50),
      (demo_version_id, 'exec-tier-lead', 'VIP Support Lead', 'executive', 60),
      (demo_version_id, 'project-manager', 'Project Manager', 'management', 70);

    insert into public.rate_service_codes (price_book_version_id, code, label, phase, applies_to_staff, sort_order)
    values
      (demo_version_id, 'travel', 'Travel', 'staff', true, 10),
      (demo_version_id, 'onsite', 'On-site', 'staff', true, 20),
      (demo_version_id, 'keynote_travel', 'Keynote travel', 'staff', true, 30),
      (demo_version_id, 'keynote_onsite', 'Keynote on-site', 'staff', true, 40),
      (demo_version_id, 'pre_event', 'Pre-event config', 'pre_event', false, 50),
      (demo_version_id, 'inventory', 'Inventory', 'pre_event', false, 60),
      (demo_version_id, 'event_reconciliation', 'Post-event reconciliation', 'post_event', false, 70),
      (demo_version_id, 'project_management', 'Project management', 'management', false, 80);

    insert into public.role_rate_matrix (
      price_book_version_id,
      role_id,
      service_code_id,
      fiscal_year,
      market,
      currency,
      rate
    )
    select
      demo_version_id,
      roles.id,
      service_codes.id,
      'FY27',
      'US',
      'USD',
      case roles.role_key
        when 'technician' then 800
        when 'lead-technician' then 950
        when 'network-technician' then 900
        when 'network-lead' then 1000
        when 'exec-tier-technician' then 900
        when 'exec-tier-lead' then 1000
        when 'project-manager' then 1100
        else 0
      end
    from public.rate_roles roles
    cross join public.rate_service_codes service_codes
    where roles.price_book_version_id = demo_version_id
      and service_codes.price_book_version_id = demo_version_id
      and service_codes.code in ('travel', 'onsite', 'keynote_travel', 'keynote_onsite');

    update public.price_book_versions
    set status = 'active'
    where id = demo_version_id;
  else
    update public.price_book_versions
    set rules = rules || '{
      "currency": "USD",
      "planningRates": { "pre": 1000, "pm": 900, "inv": 850, "recon": 850 },
      "suppliesRate": 0.045,
      "expenseTaxRate": 0.015
    }'::jsonb
    where id = demo_version_id;
  end if;
end $$;
