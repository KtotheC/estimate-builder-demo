-- Sent options remain locked in the application by default, but the owning PM can
-- explicitly unlock, edit, re-send, or delete them without an administrator. Ownership
-- remains the authorization boundary for every status; admins retain their existing
-- FOR ALL policy.

drop policy if exists "estimators update own draft estimates" on public.estimates;
drop policy if exists "estimators update own estimates" on public.estimates;

create policy "estimators update own estimates"
  on public.estimates for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
  )
  with check (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and jsonb_typeof(pricing_snapshot) = 'object'
  );

drop policy if exists "estimators delete own draft estimates" on public.estimates;
drop policy if exists "estimators delete own estimates" on public.estimates;

create policy "estimators delete own estimates"
  on public.estimates for delete
  to authenticated
  using (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
  );
