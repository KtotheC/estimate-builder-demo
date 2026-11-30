alter table public.customers
  add column if not exists invoice_bill_to text;

create or replace function public.admin_update_customer(input jsonb)
returns uuid
language plpgsql
set search_path = public, app_private
as $$
declare
  target_customer_id uuid;
  target_name text;
begin
  if not app_private.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  if input is null or jsonb_typeof(input) <> 'object' then
    raise exception 'Customer input must be an object' using errcode = '22023';
  end if;

  target_customer_id := nullif(input ->> 'customerId', '')::uuid;
  target_name := nullif(btrim(input ->> 'name'), '');

  if target_customer_id is null then
    raise exception 'Customer id is required' using errcode = '22023';
  end if;

  if target_name is null then
    raise exception 'Customer name is required' using errcode = '22023';
  end if;

  update public.customers
  set
    name = target_name,
    billing_contact = nullif(btrim(input ->> 'billingContact'), ''),
    billing_email = nullif(btrim(input ->> 'billingEmail'), ''),
    billing_address = nullif(btrim(input ->> 'billingAddress'), ''),
    invoice_bill_to = nullif(btrim(input ->> 'invoiceBillTo'), ''),
    default_location = nullif(btrim(input ->> 'defaultLocation'), ''),
    notes = nullif(btrim(input ->> 'notes'), '')
  where id = target_customer_id;

  if not found then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;

  return target_customer_id;
end;
$$;

revoke all on function public.admin_update_customer(jsonb) from public, anon;
grant execute on function public.admin_update_customer(jsonb) to authenticated;

notify pgrst, 'reload schema';
