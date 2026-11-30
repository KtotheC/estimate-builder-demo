export const REVIEWER_ADMIN_EMAIL = "reviewer@example.com"

const REVIEWER_ONLY_ADMIN_VIEWS = new Set(["financial", "staffing"])

export function isReviewerAdminEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() === REVIEWER_ADMIN_EMAIL
}

export function hasReviewerAdminAccess(
  role: string | null | undefined,
  email: string | null | undefined
) {
  return role === "admin" && isReviewerAdminEmail(email)
}

export function isReviewerOnlyAdminView(view: string) {
  return REVIEWER_ONLY_ADMIN_VIEWS.has(view)
}
