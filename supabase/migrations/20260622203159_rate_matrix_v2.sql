create table public.rate_roles (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade,
  role_key text not null,
  title text not null,
  group_name text not null check (group_name in ('technical', 'network', 'executive', 'management', 'operations')),
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (price_book_version_id, role_key)
);

create table public.rate_service_codes (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade,
  code text not null check (code in (
    'travel',
    'onsite',
    'keynote_travel',
    'keynote_onsite',
    'pre_event',
    'inventory',
    'event_reconciliation',
    'project_management',
    'on_call',
    'contingency'
  )),
  label text not null,
  phase text not null check (phase in ('staff', 'pre_event', 'post_event', 'management', 'adjustment')),
  applies_to_staff boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (price_book_version_id, code)
);

create table public.role_rate_matrix (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade,
  role_id uuid not null references public.rate_roles(id) on delete cascade,
  service_code_id uuid not null references public.rate_service_codes(id) on delete cascade,
  fiscal_year text not null check (fiscal_year in ('FY27', 'FY28', 'FY29')),
  market text not null check (market in ('US', 'UK')),
  currency text not null check (currency in ('USD', 'GBP')),
  rate numeric(12,2) not null check (rate >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (price_book_version_id, role_id, service_code_id, fiscal_year, market)
);

create index rate_roles_version_idx on public.rate_roles(price_book_version_id, sort_order);
create index rate_service_codes_version_idx on public.rate_service_codes(price_book_version_id, sort_order);
create index role_rate_matrix_version_lookup_idx on public.role_rate_matrix(price_book_version_id, fiscal_year, market);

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

  if target_status is distinct from 'draft'::public.price_book_status then
    raise exception 'Only draft price book versions can be modified';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger rate_roles_touch_updated_at before update on public.rate_roles
  for each row execute function app_private.touch_updated_at();
create trigger rate_service_codes_touch_updated_at before update on public.rate_service_codes
  for each row execute function app_private.touch_updated_at();
create trigger role_rate_matrix_touch_updated_at before update on public.role_rate_matrix
  for each row execute function app_private.touch_updated_at();

create trigger rate_roles_require_draft_version before insert or update or delete on public.rate_roles
  for each row execute function app_private.ensure_draft_rate_matrix_version();
create trigger rate_service_codes_require_draft_version before insert or update or delete on public.rate_service_codes
  for each row execute function app_private.ensure_draft_rate_matrix_version();
create trigger role_rate_matrix_require_draft_version before insert or update or delete on public.role_rate_matrix
  for each row execute function app_private.ensure_draft_rate_matrix_version();

alter table public.rate_roles enable row level security;
alter table public.rate_service_codes enable row level security;
alter table public.role_rate_matrix enable row level security;

grant select, insert, update, delete on public.rate_roles to authenticated;
grant select, insert, update, delete on public.rate_service_codes to authenticated;
grant select, insert, update, delete on public.role_rate_matrix to authenticated;

create policy "admins manage rate roles"
  on public.rate_roles for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active rate roles"
  on public.rate_roles for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = rate_roles.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage rate service codes"
  on public.rate_service_codes for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active rate service codes"
  on public.rate_service_codes for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = rate_service_codes.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage role rate matrix"
  on public.role_rate_matrix for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active role rate matrix"
  on public.role_rate_matrix for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = role_rate_matrix.price_book_version_id and v.status = 'active'
    )
  );
