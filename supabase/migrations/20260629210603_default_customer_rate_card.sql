do $$
declare
  demo_customer_id uuid;
  demo_price_book_id uuid;
  source_version_id uuid;
  default_customer_id uuid;
  default_price_book_id uuid;
  default_active_version_id uuid;
  target_version_id uuid;
  target_version_number integer;
begin
  select id
  into demo_customer_id
  from public.customers
  where lower(name) = 'acme-events'
  order by created_at asc
  limit 1;

  if demo_customer_id is null then
    return;
  end if;

  select id
  into demo_price_book_id
  from public.price_books
  where customer_id = demo_customer_id
  order by created_at asc
  limit 1;

  if demo_price_book_id is null then
    return;
  end if;

  select id
  into source_version_id
  from public.price_book_versions
  where price_book_id = demo_price_book_id
  order by case when status = 'active' then 0 else 1 end, version_number desc
  limit 1;

  if source_version_id is null then
    return;
  end if;

  select id
  into default_customer_id
  from public.customers
  where lower(name) = 'default customer'
  order by created_at asc
  limit 1;

  if default_customer_id is null then
    insert into public.customers (
      name,
      billing_contact,
      billing_email,
      billing_address,
      default_location,
      notes
    )
    values (
      'Default customer',
      '',
      '',
      '',
      'US',
      'Generic starting customer copied from Acme Events pricing for new-client estimates.'
    )
    returning id into default_customer_id;
  end if;

  insert into public.price_books (customer_id, name)
  values (default_customer_id, 'Default Event Rate Card US')
  on conflict (customer_id, name) do update
    set updated_at = now()
  returning id into default_price_book_id;

  select id
  into default_active_version_id
  from public.price_book_versions
  where price_book_id = default_price_book_id
    and status = 'active'
  limit 1;

  if default_active_version_id is not null then
    return;
  end if;

  select coalesce(max(version_number), 26) + 1
  into target_version_number
  from public.price_book_versions
  where price_book_id = default_price_book_id;

  insert into public.price_book_versions (
    price_book_id,
    version_number,
    status,
    effective_date,
    notes,
    rules
  )
  select
    default_price_book_id,
    target_version_number,
    'draft'::public.price_book_status,
    effective_date,
    'Active default pricing copied from Acme Events.',
    case
      when rules #> '{planningRates,inv}' is null then rules
      else jsonb_set(rules, '{planningRates,recon}', rules #> '{planningRates,inv}', true)
    end
  from public.price_book_versions
  where id = source_version_id
  returning id into target_version_id;

  insert into public.role_rates (price_book_version_id, title, category, tr_rate, os_rate, sort_order)
  select target_version_id, title, category, tr_rate, os_rate, sort_order
  from public.role_rates
  where price_book_version_id = source_version_id;

  insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order)
  select target_version_id, name, unit_price, sort_order
  from public.equipment_rates
  where price_book_version_id = source_version_id;

  insert into public.expense_policies (price_book_version_id, name, basis, rate, sort_order)
  select target_version_id, name, basis, rate, sort_order
  from public.expense_policies
  where price_book_version_id = source_version_id;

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
    target_version_id,
    location_label,
    bo_rate,
    bo_labor,
    bo_logistics,
    bo_equipment,
    bo_shipping,
    equipment_tax_rate
  from public.tax_policies
  where price_book_version_id = source_version_id;

  insert into public.rate_roles (
    price_book_version_id,
    role_key,
    title,
    group_name,
    description,
    sort_order
  )
  select
    target_version_id,
    role_key,
    title,
    group_name,
    description,
    sort_order
  from public.rate_roles
  where price_book_version_id = source_version_id;

  insert into public.rate_service_codes (
    price_book_version_id,
    code,
    label,
    phase,
    applies_to_staff,
    sort_order
  )
  select
    target_version_id,
    code,
    label,
    phase,
    applies_to_staff,
    sort_order
  from public.rate_service_codes
  where price_book_version_id = source_version_id;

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
    target_version_id,
    target_roles.id,
    target_service_codes.id,
    matrix.fiscal_year,
    matrix.market,
    matrix.currency,
    matrix.rate
  from public.role_rate_matrix matrix
  join public.rate_roles source_roles on source_roles.id = matrix.role_id
  join public.rate_service_codes source_service_codes on source_service_codes.id = matrix.service_code_id
  join public.rate_roles target_roles
    on target_roles.price_book_version_id = target_version_id
    and target_roles.role_key = source_roles.role_key
  join public.rate_service_codes target_service_codes
    on target_service_codes.price_book_version_id = target_version_id
    and target_service_codes.code = source_service_codes.code
  where matrix.price_book_version_id = source_version_id;

  update public.price_book_versions
  set status = 'active'
  where id = target_version_id;
end $$;
