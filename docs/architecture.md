# Estimate Builder architecture

This guide is the current technical map for engineers and AI agents. It describes the
running application and points to the code that implements each behavior. Operational
procedures stay in the linked runbooks.

## Runtime composition

- The App Router entry point composes `AuthProvider`, `AuthGate`, and the single
  `EstimateWorkspace` application surface in `src/app/page.tsx` (`Home`).
- `EstimateWorkspace` remains the owner of the active estimate and application navigation
  state in `src/components/estimate-workspace.tsx` (`EstimateWorkspace`). Presentation
  components receive that state through props; they do not own a second estimate model.
- Supabase browser configuration is selected from the public environment variables in
  `src/lib/supabase/browser.ts` (`supabaseEnvStatus`, `isStagingEnvironment`,
  `getBrowserSupabaseClient`). When those variables are absent, `AuthGate` permits an
  offline/local fallback in `src/components/auth.tsx` (`AuthGate`).

## Glossary

- **Project:** the shared identity, customer, dates, and lifecycle state that can contain
  multiple estimate options. Its contract is `ProjectFields` in
  `src/lib/project-options.ts`; `projectRecordIdForDraft` produces the local project key.
- **Estimate option:** an editable pricing scenario inside a project. Option labels are
  produced by `optionLabelForIndex` in `src/lib/project-options.ts`; the workspace creates
  them through `createNewOption` in `src/components/estimate-workspace.tsx`.
- **Revision:** an immutable saved copy of an estimate option. Hosted revisions are written
  by `createEstimateVersion` in `src/lib/supabase/estimates.ts` and restored into a new
  editable draft by the workspace revision handlers in
  `src/components/estimate-workspace.tsx`.
- **Customer:** the owner of rate cards and customer-facing defaults. Admin customer data is
  represented by `AdminCustomerRecord` in `src/lib/supabase/admin-pricing.ts`.
- **Price-book version:** a fiscal-year rate card with `draft`, `active`, or `archived`
  lifecycle state. Admin operations are implemented by `draftPriceBookFromActive`,
  `savePriceBookDraft`, `publishPriceBookDraft`, `archivePriceBookVersion`, and
  `restorePriceBookVersion` in `src/lib/supabase/admin-pricing.ts`.
- **Pricing snapshot:** the complete frozen rate-card input used by an estimate. Hosted
  snapshots use `SupabasePricingSnapshot` and are converted by
  `snapshotToEnginePriceBook` in `src/lib/supabase/pricing.ts`; the workspace recovers and
  clones them through `safePriceBookSnapshot` and `clonePriceBookSnapshot` in
  `src/components/estimate-workspace.tsx`.
- **Local cache:** browser storage used for recovery, offline/demo mode, and responsive
  editing. The keys are `STORAGE_KEY` and `ESTIMATES_STORAGE_KEY` in
  `src/components/estimate-workspace.tsx`; hosted, UUID-backed records are synchronized to
  Supabase rather than treating the cache as the shared source of truth.
- **Read-only library:** the cross-PM estimate lookup. Its server query is
  `listAdminEstimateOverview` in `src/lib/supabase/estimates.ts`, and the workspace opens a
  library document through `openLibraryEstimate` in
  `src/components/estimate-workspace.tsx` without transferring edit ownership.

## Estimate lifecycle

1. `createNewProject` in `src/components/estimate-workspace.tsx` starts a project and its
   first blank option; `createNewOption` adds another option under the same project fields.
2. `applyProjectFieldsToDraft` in `src/lib/project-options.ts` keeps project-level fields
   consistent across options while preserving option pricing data.
3. Estimate workflow status is the `SyncStatus` contract (`draft`, `review`, `sent`) in
   `src/lib/estimate-sync-mapping.ts`; project lifecycle status is the separate
   `ProjectStatus` contract (`active`, `archived`) in `src/lib/project-options.ts`.
4. Archive and restore are owner-only operations. The enforcement helpers are
   `canManageProjectStatus` and `assertRecordOwnerForSync` in
   `src/lib/estimate-sync-mapping.ts`; the user-facing policy is documented in
   [project-lifecycle.md](project-lifecycle.md).
5. Deletes use `deleteEstimateRecord` in `src/lib/supabase/estimates.ts` and tombstone
   filtering through `applyDeletedEstimateTombstones` in
   `src/lib/estimate-sync-mapping.ts`, preventing a stale local cache from resurrecting a
   hosted deletion.

## Shared money model

- `buildEstimateTotals` in `src/lib/estimate-totals.ts` is the only authoritative estimate
  rollup. Components and documents consume its `EstimateTotals` and
  `EstimateAreaTotals` results rather than rebuilding formulas.
- The engine prices staffing, four manual planning phases, equipment, logistics expenses,
  per-area taxes, shipping/ISP/supplies, folded B&O, and the optional Acme Events event
  discount in `src/lib/estimate-totals.ts` (`buildEstimateTotals`, `manualPlanningCodes`,
  `buildMiscellaneousBreakdown`, `eventDiscountLabel`).
- `auditEstimateTotals` in `src/lib/estimate-totals.ts` validates area sums and the final
  estimate rollup. A failed audit is a product error, not a display-only warning.
- The client document consumes the same totals contract in
  `src/lib/client-estimate-pdf.ts` (`downloadClientEstimatePdf`); PDF-specific code is
  responsible for layout, not pricing.

## Pricing and immutable snapshots

- PM pricing choices are loaded from active cards by `listActivePriceBooks` and frozen by
  `loadPricingSnapshot` in `src/lib/supabase/pricing.ts`.
- `snapshotToEnginePriceBook`, `snapshotToMarketRoleLibraries`, and
  `snapshotToMarketEquipmentCatalogs` in `src/lib/supabase/pricing.ts` adapt hosted rows to
  the pure engine and workspace controls.
- A saved estimate carries its own snapshot; later admin edits do not silently reprice it.
  The workspace only replaces snapshot-backed rates through its explicit rate-card
  selection/refresh flow in `src/components/estimate-workspace.tsx`.
- Admin catalog reads and mutations are centralized in
  `src/lib/supabase/admin-pricing.ts` (`listAdminPricingCatalog` and the lifecycle mutation
  functions). See [rate-card-lifecycle.md](rate-card-lifecycle.md) for the supported
  draft/active/archived transitions and historical-estimate rules.

## Persistence and synchronization

- `pushEstimateRecord` and `pushEstimateRecords` in `src/lib/supabase/estimates.ts` upsert
  hosted estimate/project rows; `pullEstimateRecords` returns the signed-in user's editable
  workspace and deletion tombstones.
- `canSyncRecord` and `syncBlockReason` in `src/lib/estimate-sync-mapping.ts` keep local-only
  identifiers out of hosted writes. `projectRowFromRecord` and `estimateRowFromRecord`
  create database rows, while `recordFromRemoteRow` reconstructs the browser document.
- `mergeRecords` in `src/lib/estimate-sync-mapping.ts` reconciles the local recovery cache
  with hosted records, preserving revision sets while honoring the newest update and remote
  project lifecycle state.
- The estimates table stores the complete editable document in its estimate payload while
  projected columns support filtering, ownership, and joins. That mapping is defined by
  `estimateRowFromRecord` and `recordFromRemoteRow` in
  `src/lib/estimate-sync-mapping.ts`.

## Authentication and access control

- `AuthProvider` in `src/components/auth.tsx` completes the Supabase PKCE session and uses
  Microsoft Entra through Supabase's Azure OAuth provider. `AuthGate` blocks configured
  environments until a session exists.
- The signed-in role comes from `public.profiles`; `AdminOnly` in
  `src/components/auth.tsx` protects admin screens in the client, while database RLS remains
  the authoritative data boundary.
- Admin user-role management calls `listProfiles` and `updateProfileRole` in
  `src/lib/supabase/profiles.ts`. Editable estimate sync is owner-scoped by
  `assertRecordOwnerForSync` in `src/lib/estimate-sync-mapping.ts`; cross-PM access uses the
  read-only `listAdminEstimateOverview` path in `src/lib/supabase/estimates.ts`.
- Database authorization, triggers, and RPCs are defined by the ordered files in
  `supabase/migrations/`.
- In demo mode (no Supabase configured) `AuthGate` lets everyone in, admin screens use local
  sample data, and nothing leaves the browser.

## Environments and deployment

- With no Supabase variables set, the app runs in demo mode on the built-in sample pricing in
  `src/lib` and stores estimates in `localStorage`. This is how the public demo runs.
- To use a real backend, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  in `.env.local` (see `.env.example`). Runtime selection and the optional staging check are
  implemented by `supabaseEnvStatus` and `isStagingEnvironment` in `src/lib/supabase/browser.ts`.
- Schema-dependent releases use expand/contract ordering. First apply an additive,
  backwards-compatible migration while the old application remains live. Then deploy code that can
  use the new schema. Remove old columns, RPC arguments, or behavior only in a later release after
  all deployed code has stopped using them. `queryWithOptionalColumns` in
  `src/lib/supabase/optional-columns.ts` provides a narrow fallback for known optional columns during
  the expansion window; permission, RLS, network, malformed-query, and unknown-column failures stay
  fatal.
- `supabase/migrations/*.sql` is the ordered schema history. `supabase/schema-bootstrap.sql`
  is only the assembled bootstrap for a new empty project, and
  `npm run db:check-bootstrap` verifies that it matches the migration sequence.
- The release gate is `npm test && npm run db:check-bootstrap && npm run build && npm run lint`.

## Change checklist

1. Read this guide and the relevant lifecycle document before editing.
2. Keep money changes in `src/lib/estimate-totals.ts` and add engine/audit tests.
3. Keep estimate writes owner-scoped and keep cross-owner library flows read-only.
4. Add a new ordered migration for schema changes; never rewrite an applied migration.
5. Run the full release gate and browser-test the affected workflow.
