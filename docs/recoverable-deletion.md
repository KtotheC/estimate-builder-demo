# Recoverable Project Deletion

## Purpose

Project deletion must be reversible without restoring an entire database backup. The normal PM
workflow is archive/restore. Permanent removal is a reviewer-reviewed lifecycle with a complete
server-side recovery snapshot, persistent anti-resurrection tombstones, and an audit trail.

This design keeps the existing project and estimate tombstones. They prevent an old browser tab or
local cache from recreating deleted records. Recovery removes only the tombstones covered by the
approved snapshot, then restores the original rows in one transaction.

## User workflow

### PM workflow

- PMs can archive and restore projects they own immediately.
- The destructive `Delete project` action becomes `Request deletion`.
- A request uses a short confirmation showing the project ID and option count. PMs do not enter a reason.
- A project with a pending request remains available and editable until the reviewer approves it.
- The requesting PM can cancel a pending request.
- PMs and other admins cannot approve, reject, restore, or purge projects.

### reviewer workflow

The `reviewer@example.com` admin profile has a private `Project deletion` page with two views:

1. **Pending requests**: project, owner, customer, options, requested time, and Approve /
   Reject actions.
2. **Recycle bin**: deleted project, original owner, deletion time, option count, recovery expiry,
   external project link state, and Restore / Permanently purge actions.

Approval requires a confirmation that names the project ID. Rejection records a reviewer note.
Restoration is available while the recovery payload exists. Purge is disabled until the 90-day
retention date and requires a second confirmation. V1 never purges automatically.

The database derives the reviewer identity from `auth.users.email`, not the editable
`public.profiles.email` field, and also requires the reviewer's profile to retain the `admin` role. Hiding
the page in the browser is only a convenience; RLS and every lifecycle RPC enforce the same rule.

## Database model

### `project_deletion_requests`

- `id uuid primary key`
- `client_project_id text not null`
- `project_id uuid null references projects(id) on delete set null`
- `project_owner_id uuid not null references profiles(id)`
- `requested_by uuid not null references profiles(id)`
- `reason text null` (retained for historical requests and compatibility with older clients)
- `status text not null check (status in ('pending', 'approved', 'rejected', 'cancelled'))`
- `requested_at timestamptz not null`
- `resolved_at timestamptz null`
- `resolved_by uuid null references profiles(id)`
- `resolution_note text null`
- only one pending request per project

Owners can read their requests. Only the reviewer can read all requests. Direct table writes
are revoked; security-definer RPCs enforce ownership and reviewer authorization.

### `deleted_project_backups`

- `id uuid primary key`
- `client_project_id text not null`
- `original_project_id uuid not null`
- `project_owner_id uuid not null references profiles(id)`
- `request_id uuid null references project_deletion_requests(id)`
- `snapshot_version integer not null default 1`
- `snapshot jsonb null`
- `status text not null check (status in ('deleted', 'restored', 'purged'))`
- `deleted_at timestamptz not null`
- `deleted_by uuid not null references profiles(id)`
- `purge_after timestamptz not null default (now() + interval '90 days')`
- `restored_at`, `restored_by`, `purged_at`, and `purged_by` audit fields

Only the reviewer can read this table. Direct writes are revoked. Purge clears `snapshot`
and marks the record `purged`; it does not remove the audit row or anti-resurrection tombstones.

The versioned snapshot contains the exact rows that would otherwise be cascade-deleted:

- one `projects` row
- every project `estimates` row
- related `estimate_versions`
- related `estimate_documents`
- related `invoice_documents`
- related `closure_documents`

Customer and price-book rows are referenced, not copied. Approval fails rather than producing a
partial backup if the project grouping contains another owner's estimate.

## RPC contract

### Owner actions

- `request_project_deletion(input_client_project_id text, input_reason text default null) returns uuid`
  - authenticated owner only
  - accepts an omitted reason; older clients may still provide one
  - returns the existing pending request ID on a safe retry
- `cancel_project_deletion(input_request_id uuid) returns text`
  - owner or reviewer, pending requests only
  - returns `cancelled`, `absent`, or `refused`

### reviewer-only reviewer actions

- `admin_approve_project_deletion(input_request_id uuid) returns uuid`
  - locks the request, project, and estimate rows
  - writes and verifies the complete snapshot
  - writes project and estimate tombstones for the original owner
  - deletes estimates and project in the existing safe order
  - marks the request approved and returns the backup ID
- `admin_reject_project_deletion(input_request_id uuid, input_note text) returns text`
  - records the rejection and leaves project data unchanged
- `admin_restore_deleted_project(input_backup_id uuid) returns text`
  - refuses purged, already-restored, malformed, or conflicting snapshots
  - removes the snapshot's project and estimate tombstones
  - restores project, estimates, and dependent rows with original IDs and ownership
  - marks the backup restored; returns `restored`, `conflict`, or `refused`
- `admin_purge_deleted_project(input_backup_id uuid) returns text`
  - requires the reviewer and `now() >= purge_after`
  - clears the recovery payload but retains audit metadata and tombstones

All functions deny `anon`, explicitly grant `authenticated`, use an empty `search_path`, and check
`auth.uid()` / `app_private.is_project_deletion_reviewer()` inside the public boundary. The reviewer
reviewer helper verifies both the canonical Auth email and current `admin` role. The original
transaction bodies are private implementation functions with no direct authenticated grant.

The existing `delete_project_with_tombstones` RPC is retired for estimators after the new UI is
deployed. During rollout, a direct call from an old client must fail closed rather than bypass the
approval process.

## Application behavior

- The Projects screen replaces direct deletion with request/cancel controls and a pending badge.
- The reviewer-only review page loads requests and backups from Supabase; it has no local/demo
  mutation path and is absent from every other profile's navigation.
- Approval removes the project from owner workspaces through the existing tombstone pull and
  cross-tab merge behavior.
- Restore does not transfer ownership. The project returns to the original PM with its original
  client IDs, UUIDs, options, revisions, pricing snapshots, statuses, and generated-document data.
- A restored project defaults to `archived` so the reviewer or the owner explicitly returns it to active
  work after checking it.
- Existing deletions made before this feature have no snapshot and still require database backup
  recovery.

## External project boundary

V1 records any linked external project ID and state present in the project snapshot but does not
delete or recreate data in that external system. The reviewer confirmation states that restoring a
project here does not restore an externally deleted project.

## Rollout

1. Add tables, RLS, indexes, and RPCs as an additive migration.
2. Rebuild and verify `supabase/schema-bootstrap.sql`.
3. Apply the expansion migration to staging and verify permissions/readbacks.
4. Deploy the request and reviewer-only recycle-bin UI to staging.
5. Test owner request/cancel, reviewer reject/approve, another admin's denial, two-tab disappearance,
   refresh persistence, database tombstones, complete snapshot contents, restore, and post-restore
   editing.
6. Add the contract migration that disables the old direct-delete RPC for estimators.
7. Obtain explicit production approval, apply and verify migrations, then promote the app.

Vercel never applies these migrations. The production migration guard must remain blocking until
all repository migrations are recorded in production.

## Acceptance tests

- A PM cannot hard-delete a project or act on another PM's request.
- Repeated requests do not create duplicate pending rows.
- PM deletion requests do not require a reason.
- reviewer rejection and PM cancellation preserve the project unchanged.
- Approval captures every project option and dependent row before deletion.
- A stale second tab cannot recreate an approved deletion.
- Restore recreates the original IDs and payloads, removes matching tombstones, and returns the
  project archived to its original owner.
- Restore refuses conflicts and never overwrites a live project.
- Purge is impossible before 90 days and leaves tombstones plus audit metadata afterward.
- `anon` cannot execute any lifecycle RPC; estimators and other admins cannot execute reviewer
  RPCs or read recovery payloads.
- Full test, bootstrap, build, and lint gates pass.
