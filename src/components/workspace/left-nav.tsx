"use client"

import { Moon, Sun } from "lucide-react"

import { AuthPanel, useAuth } from "@/components/auth"
import { ResetDemoButton } from "@/components/workspace/reset-demo-button"
import { type AppView, type ThemeMode } from "@/components/workspace/workspace-foundation"
import { hasReviewerAdminAccess } from "@/lib/reviewer-admin-access"
import { isProjectDeletionReviewerEmail } from "@/lib/project-deletion-ui-helpers"
import { cn } from "@/lib/utils"

export function LeftNav({
  activeView,
  invoicingEnabled,
  theme,
  onTheme,
  onView,
}: {
  activeView: AppView
  invoicingEnabled: boolean
  theme: ThemeMode
  onTheme: (theme: ThemeMode) => void
  onView: (view: AppView) => void
}) {
  const { state, role } = useAuth()
  const isAdmin = role === "admin"
  const signedInEmail = state.status === "signed-in" ? state.session.user.email : null
  const canViewReviewerAdminInsights = hasReviewerAdminAccess(role, signedInEmail)
  const isProjectDeletionReviewer = role === "admin" && isProjectDeletionReviewerEmail(
    signedInEmail
  )
  const authInactive = state.status === "unconfigured"
  const canReadEstimateLibrary = isAdmin || role === "estimator" || authInactive
  const adminItems: Array<{ label: string; value: AppView }> = [
    ...(canReadEstimateLibrary ? [{ label: "All estimates", value: "overview" as AppView }] : []),
    ...(canReadEstimateLibrary && invoicingEnabled ? [{ label: "All invoicing", value: "invoices" as AppView }] : []),
    ...(isAdmin || authInactive ? [{ label: "Customers & pricing", value: "admin" as AppView }] : []),
    ...(canViewReviewerAdminInsights ? [{ label: "Estimate value", value: "financial" as AppView }] : []),
    ...(canViewReviewerAdminInsights ? [{ label: "Staffing demand", value: "staffing" as AppView }] : []),
    ...(isProjectDeletionReviewer ? [{ label: "Project deletion", value: "deletion" as AppView }] : []),
    // Users & roles is server-backed with no demo fallback, so it stays admin-only.
    ...(isAdmin ? [{ label: "Users & roles", value: "users" as AppView }] : []),
  ]
  const primaryItems: Array<{ label: string; value: AppView }> = [
    { label: "Projects", value: "estimates" },
    { label: "Builder", value: "builder" },
  ]
  return (
    <>
    <nav
      aria-label="Primary"
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#e4e4e7] bg-[#fafafa] px-2 py-1.5 lg:hidden"
    >
      <div className="mr-1 flex h-[22px] shrink-0 items-center justify-center rounded-md border-[1.5px] border-[#b9342f] px-1.5 text-[10px] leading-none font-extrabold text-[#b9342f]">
        Demo
      </div>
      {[...primaryItems, ...adminItems].map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onView(item.value)}
          aria-current={activeView === item.value ? "page" : undefined}
          className={cn(
            "shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap",
            activeView === item.value ? "bg-[#ecebff] font-semibold text-[#4338ca]" : "text-[#71717a] hover:bg-white hover:text-[#3f3f46]"
          )}
        >
          {item.label}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onTheme(theme === "dark" ? "light" : "dark")}
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[#71717a] hover:bg-white"
      >
        {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>
    </nav>
    <aside className="sticky top-0 hidden h-full w-[194px] shrink-0 overflow-y-auto border-r border-[#e4e4e7] bg-[#fafafa] py-3.5 lg:block">
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 px-4 pb-4">
          <div className="flex h-[26px] shrink-0 items-center justify-center rounded-md border-[1.5px] border-[#b9342f] px-1.5 text-xs leading-none font-extrabold text-[#b9342f]">
            Demo
          </div>
          <div className="text-xs font-semibold text-[#3f3f46]">Estimate Builder</div>
        </div>
        <NavGroup
          label="Build"
          items={primaryItems}
          active={activeView}
          onSelect={onView}
        />
        {adminItems.length ? (
          <NavGroup
            label="Admin"
            items={adminItems}
            active={activeView}
            onSelect={onView}
          />
        ) : null}
        <div className="mt-auto space-y-2 px-3">
          <AuthPanel />
          <ResetDemoButton className="w-full" />
          <div className="rounded-md border border-[#e4e4e7] bg-white p-1">
            <div className="grid grid-cols-2 gap-1" aria-label="Appearance">
              {([
                { value: "light", label: "Light", icon: Sun },
                { value: "dark", label: "Dark", icon: Moon },
              ] as const).map((item) => {
                const Icon = item.icon
                const selected = theme === item.value
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onTheme(item.value)}
                    className={cn(
                      "inline-flex h-7 items-center justify-center gap-1.5 rounded-[6px] text-[11px] font-semibold transition",
                      selected
                        ? "bg-[#18181b] text-white"
                        : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#3f3f46]"
                    )}
                  >
                    <Icon className="size-3.5" />
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </aside>
    </>
  )
}

function NavGroup({
  label,
  items,
  active,
  onSelect,
}: {
  label: string
  items: Array<string | { label: string; value: AppView }>
  active?: AppView
  onSelect?: (view: AppView) => void
}) {
  return (
    <div className="mb-2">
      <div className="px-4 py-1 text-[9px] font-semibold uppercase tracking-[1px] text-[#a1a1aa]">{label}</div>
      {items.map((item) => {
        const itemLabel = typeof item === "string" ? item : item.label
        const itemValue = typeof item === "string" ? null : item.value
        const isActive = itemValue ? active === itemValue : false
        if (itemValue && onSelect) {
          return (
            <button
              key={itemLabel}
              type="button"
              onClick={() => onSelect(itemValue)}
              className={cn(
                "mx-2 flex w-[calc(100%-16px)] rounded-md px-2.5 py-[7px] text-left text-xs font-medium",
                isActive ? "bg-[#ecebff] font-semibold text-[#4338ca]" : "text-[#71717a] hover:bg-white hover:text-[#3f3f46]"
              )}
            >
              {itemLabel}
            </button>
          )
        }
        return (
          <div key={itemLabel} className="mx-2 rounded-md px-2.5 py-[7px] text-xs font-medium text-[#71717a]">
            {itemLabel}
          </div>
        )
      })}
    </div>
  )
}
