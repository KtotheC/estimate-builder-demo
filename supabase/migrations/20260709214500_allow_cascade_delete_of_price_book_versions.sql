-- Deleting a price-book version could never succeed once it had any rate rows —
-- which is every real card.
--
-- role_rates / equipment_rates / expense_policies / tax_policies (and the rate-matrix
-- tables) all reference price_book_versions ON DELETE CASCADE. Postgres removes the
-- parent row first and then cascades to the children, so by the time the child's
-- BEFORE DELETE guard runs, its version row is already gone: the status lookup returns
-- NULL and the guard raises "Only draft or active price book versions can be modified".
-- The admin_delete_price_book_version RPC therefore always failed, and the Delete
-- button in the admin UI could not work.
--
-- A NULL status on DELETE means exactly one thing: the parent version is being deleted
-- in this same statement, and admin_delete_price_book_version already authorized that
-- (admin-only, and it refuses to touch an active version). Let the cascade through.
-- Every other path is unchanged: deleting or editing a child row while its version
-- still exists is still restricted to draft/active versions.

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

  -- Cascade from deleting the version itself: the parent row is already gone.
  if tg_op = 'DELETE' and target_status is null then
    return old;
  end if;

  if target_status is null or target_status not in ('draft'::public.price_book_status, 'active'::public.price_book_status) then
    raise exception 'Only draft or active price book versions can be modified';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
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

  if tg_op = 'DELETE' and target_status is null then
    return old;
  end if;

  if target_status is null or target_status not in ('draft'::public.price_book_status, 'active'::public.price_book_status) then
    raise exception 'Only draft or active price book versions can be modified';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

-- Archived versions are historical and must stay deletable by an admin cleaning up:
-- the RPC already refuses to delete an active version, which is the invariant that
-- matters (an estimate's snapshot never resolves live against these rows anyway).
