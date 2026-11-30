import { REVIEWER_ADMIN_EMAIL, isReviewerAdminEmail } from "@/lib/reviewer-admin-access"

export const PROJECT_DELETION_REVIEWER_EMAIL = REVIEWER_ADMIN_EMAIL
export const isProjectDeletionReviewerEmail = isReviewerAdminEmail

export function projectDeletionUnavailableMessage(client: unknown) {
  return client
    ? "Project deletion is unavailable in this environment. The recoverable-deletion database migration or client contract is not deployed yet."
    : "Connect to Supabase to use recoverable project deletion. Local and demo data cannot be deleted or restored here."
}

export function canPurgeProjectBackup(purgeAfter: string, now = new Date()) {
  const timestamp = Date.parse(purgeAfter)
  return Number.isFinite(timestamp) && timestamp <= now.getTime()
}

export function pendingRequestByProject<T extends { status: string; clientProjectId: string }>(requests: T[]) {
  return new Map(
    requests
      .filter((request) => request.status === "pending")
      .map((request) => [request.clientProjectId, request])
  )
}
