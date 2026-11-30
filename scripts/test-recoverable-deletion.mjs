import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const foundation = readFileSync(
  new URL("../supabase/migrations/20260803212537_add_recoverable_project_deletion.sql", import.meta.url),
  "utf8",
)
const retirement = readFileSync(
  new URL("../supabase/migrations/20260803212548_retire_direct_project_delete.sql", import.meta.url),
  "utf8",
)
const reviewerRestriction = readFileSync(
  new URL("../supabase/migrations/20260812195233_restrict_project_deletion_to_reviewer.sql", import.meta.url),
  "utf8",
)
const optionalReason = readFileSync(
  new URL("../supabase/migrations/20260824183154_make_project_deletion_reason_optional.sql", import.meta.url),
  "utf8",
)
const bootstrap = readFileSync(
  new URL("../supabase/schema-bootstrap.sql", import.meta.url),
  "utf8",
)

test("recoverable deletion keeps request audit rows when projects are deleted", () => {
  assert.match(
    foundation,
    /project_id uuid references public\.projects\(id\) on delete set null,\n/,
  )
  assert.doesNotMatch(foundation, /project_id uuid not null references public\.projects/)
  assert.match(foundation, /project_deletion_requests_one_pending_idx/)
  assert.match(foundation, /deleted_project_backups_request_idx/)
})

test("recovery snapshot covers every dependent document table", () => {
  for (const table of [
    "projects",
    "estimates",
    "estimate_versions",
    "estimate_documents",
    "invoice_documents",
    "closure_documents",
  ]) {
    assert.match(foundation, new RegExp(`'${table}',`))
  }

  assert.match(foundation, /jsonb_build_array\(to_jsonb\(target_project\)\)/)
  assert.match(foundation, /jsonb_agg\(to_jsonb\(v\)/)
  assert.match(foundation, /jsonb_agg\(to_jsonb\(d\)/)
})

test("lifecycle RPCs are security-definer authenticated-only endpoints", () => {
  for (const functionName of [
    "request_project_deletion",
    "cancel_project_deletion",
    "admin_reject_project_deletion",
    "admin_approve_project_deletion",
    "admin_restore_deleted_project",
    "admin_purge_deleted_project",
  ]) {
    assert.match(foundation, new RegExp(`function public\\.${functionName}`))
    assert.match(foundation, new RegExp(`revoke all on function public\\.${functionName}`))
    assert.match(foundation, new RegExp(`grant execute on function public\\.${functionName}[^;]+ to authenticated`))
  }

  assert.match(foundation, /security definer\nset search_path = ''/)
  assert.match(foundation, /on public\.deleted_project_backups for select[\s\S]+using \(app_private\.is_admin\(\)\)/)
})

test("only the reviewer's canonical Auth identity can review deletion records", () => {
  assert.match(reviewerRestriction, /function app_private\.is_project_deletion_reviewer\(\)/)
  assert.match(reviewerRestriction, /from auth\.users u/)
  assert.match(reviewerRestriction, /join public\.profiles p on p\.id = u\.id/)
  assert.match(reviewerRestriction, /lower\(btrim\(coalesce\(u\.email, ''\)\)\) = 'reviewer@example\.com'/)
  assert.match(reviewerRestriction, /p\.role = 'admin'::public\.app_role/)
  assert.match(reviewerRestriction, /using \(app_private\.is_project_deletion_reviewer\(\)\)/)
  assert.doesNotMatch(reviewerRestriction, /profiles p[\s\S]{0,200}p\.email/)
})

test("reviewer RPCs wrap private transaction bodies and deny direct authenticated execution", () => {
  for (const functionName of [
    "admin_reject_project_deletion",
    "admin_approve_project_deletion",
    "admin_restore_deleted_project",
    "admin_purge_deleted_project",
  ]) {
    assert.match(reviewerRestriction, new RegExp(`alter function public\\.${functionName}\\([^;]+ set schema app_private`))
    assert.match(reviewerRestriction, new RegExp(`revoke all on function app_private\\.${functionName}\\([^;]+ from public, anon, authenticated`))
    assert.match(reviewerRestriction, new RegExp(`function public\\.${functionName}`))
  }

  assert.match(reviewerRestriction, /if not app_private\.is_project_deletion_reviewer\(\) then/g)
  assert.match(reviewerRestriction, /Project deletion reviewer access required/)
  assert.match(reviewerRestriction, /Direct project deletion is retired; request Reviewer approval first/)
})

test("legacy direct project deletion fails closed without deleting rows", () => {
  assert.match(retirement, /Direct project deletion is retired; request admin approval first/)
  assert.doesNotMatch(retirement, /delete from public\.(projects|estimates)/)
  assert.match(retirement, /revoke all on function public\.delete_project_with_tombstones\(text\) from public, anon/)
})

test("PM deletion requests no longer require a reason and old RPC calls remain compatible", () => {
  assert.match(optionalReason, /alter column reason drop not null/)
  assert.match(optionalReason, /input_reason text default null/)
  assert.match(optionalReason, /normalized_reason text := nullif\(btrim\(input_reason\), ''\)/)
  assert.doesNotMatch(optionalReason, /Deletion reason is required/)
  assert.match(optionalReason, /grant execute on function public\.request_project_deletion\(text, text\) to authenticated/)
  assert.match(optionalReason, /notify pgrst, 'reload schema'/)
})

test("schema bootstrap includes all ordered recoverable deletion migrations", () => {
  const foundationOffset = bootstrap.indexOf("BEGIN 20260803212537_add_recoverable_project_deletion.sql")
  const retirementOffset = bootstrap.indexOf("BEGIN 20260803212548_retire_direct_project_delete.sql")
  const reviewerOffset = bootstrap.indexOf("BEGIN 20260812195233_restrict_project_deletion_to_reviewer.sql")
  const optionalReasonOffset = bootstrap.indexOf("BEGIN 20260824183154_make_project_deletion_reason_optional.sql")

  assert.notEqual(foundationOffset, -1)
  assert.notEqual(retirementOffset, -1)
  assert.notEqual(reviewerOffset, -1)
  assert.notEqual(optionalReasonOffset, -1)
  assert.ok(foundationOffset < retirementOffset && retirementOffset < reviewerOffset && reviewerOffset < optionalReasonOffset)
  assert.match(bootstrap, /create table if not exists public\.project_deletion_requests/)
  assert.match(bootstrap, /create table if not exists public\.deleted_project_backups/)
  assert.match(bootstrap, /create or replace function app_private\.is_project_deletion_reviewer\(\)/)
  assert.match(bootstrap, /input_reason text default null/)
})
