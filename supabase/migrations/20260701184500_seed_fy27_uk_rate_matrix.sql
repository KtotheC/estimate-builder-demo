do $$
begin
  execute 'alter table public.role_rate_matrix disable trigger role_rate_matrix_require_draft_version';

  begin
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
      versions.id,
      roles.id,
      service_codes.id,
      'FY27',
      'UK',
      'GBP',
      case roles.role_key
        when 'technician' then 600
        when 'network-technician' then 650
        when 'exec-tier-technician' then 650
        when 'lead-technician' then 700
        when 'network-lead' then 750
        when 'exec-tier-lead' then 750
        when 'project-manager' then 800
        else 0
      end
    from public.price_book_versions versions
    join public.price_books books on books.id = versions.price_book_id
    join public.customers customers on customers.id = books.customer_id
    join public.rate_roles roles on roles.price_book_version_id = versions.id
    join public.rate_service_codes service_codes on service_codes.price_book_version_id = versions.id
    where lower(customers.name) in ('acme-events', 'default customer')
      and versions.version_number = 27
      and service_codes.code in ('travel', 'onsite', 'keynote_travel', 'keynote_onsite')
    on conflict (price_book_version_id, role_id, service_code_id, fiscal_year, market)
    do update set
      currency = excluded.currency,
      rate = excluded.rate,
      updated_at = now();
  exception when others then
    execute 'alter table public.role_rate_matrix enable trigger role_rate_matrix_require_draft_version';
    raise;
  end;

  execute 'alter table public.role_rate_matrix enable trigger role_rate_matrix_require_draft_version';
end $$;
