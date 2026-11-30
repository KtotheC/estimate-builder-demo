-- The UI lets a PM delete any of their options, but the RLS delete policy only matched
-- drafts. Deleting a review-status option removed it locally, silently deleted nothing
-- on the server (a 0-row DELETE is not an error), and the option resurrected from the
-- server on the next load — the exact bug the delete-propagation commit was meant to
-- fix, still live for non-draft statuses.
--
-- Estimators can now delete their own draft AND review options. Sent stays undeletable
-- for estimators (it went to a client; removing it is an admin action) — the client
-- verifies the deleted row count and tells the PM instead of pretending.

drop policy if exists "estimators delete own draft estimates" on public.estimates;

create policy "estimators delete own draft estimates"
  on public.estimates for delete
  to authenticated
  using (
    (select auth.uid()) is not null
    and created_by = (select auth.uid())
    and status::text in ('draft', 'review')
  );
