create extension if not exists pgcrypto;

create schema if not exists app_private;

create type public.app_role as enum ('admin', 'estimator');
create type public.price_book_status as enum ('draft', 'active', 'archived');
create type public.estimate_status as enum ('draft', 'sent', 'closed', 'void');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role public.app_role not null default 'estimator',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  billing_contact text,
  billing_email text,
  billing_address text,
  default_location text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.price_books (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, name)
);

create table public.price_book_versions (
  id uuid primary key default gen_random_uuid(),
  price_book_id uuid not null references public.price_books(id) on delete cascade,
  version_number integer not null,
  status public.price_book_status not null default 'draft',
  effective_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (price_book_id, version_number)
);

create unique index price_book_versions_one_active
  on public.price_book_versions(price_book_id)
  where status = 'active';

create table public.role_rates (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade,
  title text not null,
  category text not null check (category in ('project_management', 'inventory_ops', 'technical_support')),
  tr_rate numeric(12,2) not null check (tr_rate >= 0),
  os_rate numeric(12,2) not null check (os_rate >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.equipment_rates (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade,
  name text not null,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expense_policies (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade,
  name text not null,
  basis text not null check (basis in ('perNight', 'perDay', 'perOnsiteDay', 'perPerson')),
  rate numeric(12,2) not null check (rate >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tax_policies (
  id uuid primary key default gen_random_uuid(),
  price_book_version_id uuid not null references public.price_book_versions(id) on delete cascade unique,
  location_label text,
  bo_rate numeric(8,4) not null default 0 check (bo_rate >= 0),
  bo_labor boolean not null default false,
  bo_logistics boolean not null default true,
  bo_equipment boolean not null default false,
  bo_shipping boolean not null default false,
  equipment_tax_rate numeric(8,4) not null default 0 check (equipment_tax_rate >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.estimates (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  price_book_version_id uuid not null references public.price_book_versions(id),
  status public.estimate_status not null default 'draft',
  estimate jsonb not null,
  pricing_snapshot jsonb not null,
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  sent_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.estimate_documents (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
  document_date date not null default current_date,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.invoice_documents (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
  invoice_number text not null,
  invoice_date date not null default current_date,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.closure_documents (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
  closure_date date not null default current_date,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index customers_name_idx on public.customers using btree (name);
create index price_books_customer_id_idx on public.price_books(customer_id);
create index price_book_versions_price_book_id_status_idx on public.price_book_versions(price_book_id, status);
create index role_rates_version_idx on public.role_rates(price_book_version_id, sort_order);
create index equipment_rates_version_idx on public.equipment_rates(price_book_version_id, sort_order);
create index expense_policies_version_idx on public.expense_policies(price_book_version_id, sort_order);
create index estimates_customer_id_status_idx on public.estimates(customer_id, status);
create index estimates_price_book_version_id_idx on public.estimates(price_book_version_id);

create or replace function app_private.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function app_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'admin'
    );
$$;

create or replace function app_private.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid()),
    case when coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
      then 'admin'::public.app_role
      else 'estimator'::public.app_role
    end
  );
$$;

create or replace function app_private.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    case when coalesce(new.raw_app_meta_data ->> 'role', '') = 'admin'
      then 'admin'::public.app_role
      else 'estimator'::public.app_role
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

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

  if target_status is distinct from 'draft'::public.price_book_status then
    raise exception 'Only draft price book versions can be modified';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger profiles_touch_updated_at before update on public.profiles
  for each row execute function app_private.touch_updated_at();
create trigger customers_touch_updated_at before update on public.customers
  for each row execute function app_private.touch_updated_at();
create trigger price_books_touch_updated_at before update on public.price_books
  for each row execute function app_private.touch_updated_at();
create trigger price_book_versions_touch_updated_at before update on public.price_book_versions
  for each row execute function app_private.touch_updated_at();
create trigger role_rates_touch_updated_at before update on public.role_rates
  for each row execute function app_private.touch_updated_at();
create trigger equipment_rates_touch_updated_at before update on public.equipment_rates
  for each row execute function app_private.touch_updated_at();
create trigger expense_policies_touch_updated_at before update on public.expense_policies
  for each row execute function app_private.touch_updated_at();
create trigger tax_policies_touch_updated_at before update on public.tax_policies
  for each row execute function app_private.touch_updated_at();
create trigger estimates_touch_updated_at before update on public.estimates
  for each row execute function app_private.touch_updated_at();

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_user_profile();

create trigger role_rates_require_draft_version before insert or update or delete on public.role_rates
  for each row execute function app_private.ensure_draft_price_book_version();
create trigger equipment_rates_require_draft_version before insert or update or delete on public.equipment_rates
  for each row execute function app_private.ensure_draft_price_book_version();
create trigger expense_policies_require_draft_version before insert or update or delete on public.expense_policies
  for each row execute function app_private.ensure_draft_price_book_version();
create trigger tax_policies_require_draft_version before insert or update or delete on public.tax_policies
  for each row execute function app_private.ensure_draft_price_book_version();

alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.price_books enable row level security;
alter table public.price_book_versions enable row level security;
alter table public.role_rates enable row level security;
alter table public.equipment_rates enable row level security;
alter table public.expense_policies enable row level security;
alter table public.tax_policies enable row level security;
alter table public.estimates enable row level security;
alter table public.estimate_documents enable row level security;
alter table public.invoice_documents enable row level security;
alter table public.closure_documents enable row level security;

grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.price_books to authenticated;
grant select, insert, update, delete on public.price_book_versions to authenticated;
grant select, insert, update, delete on public.role_rates to authenticated;
grant select, insert, update, delete on public.equipment_rates to authenticated;
grant select, insert, update, delete on public.expense_policies to authenticated;
grant select, insert, update, delete on public.tax_policies to authenticated;
grant select, insert, update, delete on public.estimates to authenticated;
grant select, insert, update, delete on public.estimate_documents to authenticated;
grant select, insert, update, delete on public.invoice_documents to authenticated;
grant select, insert, update, delete on public.closure_documents to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant usage on schema app_private to authenticated;
grant execute on function app_private.is_admin() to authenticated;
grant execute on function app_private.current_app_role() to authenticated;

create policy "profiles are visible to self and admins"
  on public.profiles for select
  using (id = auth.uid() or app_private.is_admin());

create policy "admins update profiles"
  on public.profiles for update
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "admins manage customers"
  on public.customers for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read customers"
  on public.customers for select
  using (auth.role() = 'authenticated');

create policy "admins manage price books"
  on public.price_books for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read price books"
  on public.price_books for select
  using (auth.role() = 'authenticated');

create policy "admins manage price book versions"
  on public.price_book_versions for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active price book versions"
  on public.price_book_versions for select
  using (app_private.is_admin() or status = 'active');

create policy "admins manage role rates"
  on public.role_rates for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active role rates"
  on public.role_rates for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = role_rates.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage equipment rates"
  on public.equipment_rates for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active equipment rates"
  on public.equipment_rates for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = equipment_rates.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage expense policies"
  on public.expense_policies for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active expense policies"
  on public.expense_policies for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = expense_policies.price_book_version_id and v.status = 'active'
    )
  );

create policy "admins manage tax policies"
  on public.tax_policies for all
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "estimators read active tax policies"
  on public.tax_policies for select
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.price_book_versions v
      where v.id = tax_policies.price_book_version_id and v.status = 'active'
    )
  );

create policy "authenticated users manage estimates"
  on public.estimates for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "authenticated users manage estimate documents"
  on public.estimate_documents for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "authenticated users manage invoice documents"
  on public.invoice_documents for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "authenticated users manage closure documents"
  on public.closure_documents for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');
