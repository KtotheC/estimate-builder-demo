do $$
declare
  demo_price_book_id uuid;
  source_version_id uuid;
  target_version_id uuid;
  next_version_number integer;
begin
  select pb.id
  into demo_price_book_id
  from public.price_books pb
  join public.customers c on c.id = pb.customer_id
  where lower(c.name) = 'acme-events'
  order by pb.created_at asc
  limit 1;

  if demo_price_book_id is null then
    return;
  end if;

  select id
  into target_version_id
  from public.price_book_versions
  where price_book_id = demo_price_book_id
    and status = 'draft'
  order by version_number desc
  limit 1;

  if target_version_id is null then
    select id
    into source_version_id
    from public.price_book_versions
    where price_book_id = demo_price_book_id
    order by case when status = 'active' then 0 else 1 end, version_number desc
    limit 1;

    if source_version_id is null then
      return;
    end if;

    select coalesce(max(version_number), 0) + 1
    into next_version_number
    from public.price_book_versions
    where price_book_id = demo_price_book_id;

    insert into public.price_book_versions (
      price_book_id,
      version_number,
      status,
      effective_date,
      notes,
      rules
    )
    select
      price_book_id,
      next_version_number,
      'draft'::public.price_book_status,
      effective_date,
      'Draft with full rental equipment catalog.',
      rules
    from public.price_book_versions
    where id = source_version_id
    returning id into target_version_id;

    insert into public.role_rates (price_book_version_id, title, category, tr_rate, os_rate, sort_order)
    select target_version_id, title, category, tr_rate, os_rate, sort_order
    from public.role_rates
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
  end if;

  with equipment(name, unit_price, sort_order) as (
    values
      ('Color Printer (11x17)', 650, 10),
      ('Wi-Fi Access Point', 400, 20),
      ('10-port Switch', 120, 30),
      ('24-port Switch', 260, 40),
      ('48-port Switch', 300, 50),
      ('Fibre Aggregation Switch', 450, 60),
      ('Copper Aggregation Switch', 300, 70),
      ('Server Rack (Large)', 24000, 80),
      ('Server Rack (Medium)', 16000, 90),
      ('Server Rack (Small)', 12000, 100),
      ('Edge Rack (Large)', 6000, 110),
      ('Edge Rack (Small)', 3500, 120),
      ('Wi-Fi Controller', 2500, 130),
      ('Firewall Kit', 3000, 140),
      ('SD-WAN Appliance Pair', 2800, 150),
      ('SD-WAN Appliance (Medium)', 900, 160),
      ('SD-WAN Appliance (Small)', 450, 170),
      ('Branch Router', 200, 180),
      ('Branch Router (Wi-Fi)', 200, 190),
      ('Streaming Encoder Kit', 6500, 200),
      ('Stackable Switch Rental', 700, 210)
  )
  insert into public.equipment_rates (price_book_version_id, name, unit_price, sort_order)
  select target_version_id, equipment.name, equipment.unit_price, equipment.sort_order
  from equipment
  where not exists (
    select 1
    from public.equipment_rates existing
    where existing.price_book_version_id = target_version_id
      and lower(regexp_replace(replace(existing.name, 'Pritner', 'Printer'), '[^a-z0-9]+', '', 'g')) =
        lower(regexp_replace(replace(equipment.name, 'Pritner', 'Printer'), '[^a-z0-9]+', '', 'g'))
  );
end $$;
