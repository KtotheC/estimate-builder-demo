-- An estimator could never mark their own estimate "sent": the UPDATE policy's WITH
-- CHECK only accepted draft/review, so the row's new status failed the policy at the
-- moment of transition. In the app every PM save syncs the whole estimate row, so a PM
-- clicking through to "sent" would hit a permanent RLS error while the admin path
-- worked fine.
--
-- Allow the transition while keeping "sent" terminal for estimators: the USING clause
-- still only matches rows currently in draft/review, so once a row is sent an estimator
-- cannot update it again (or delete it — that policy still requires draft). Admins are
-- unaffected ("admins manage estimates" is FOR ALL).

drop policy if exists "estimators update own draft estimates" on public.estimates;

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
    and status::text in ('draft', 'review', 'sent')
    and jsonb_typeof(pricing_snapshot) = 'object'
  );
