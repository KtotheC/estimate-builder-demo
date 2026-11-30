import { appBannerState } from "@/lib/app-environment"
import { isStagingEnvironment, supabaseEnvStatus } from "@/lib/supabase/browser"

/**
 * Fixed banner for non-production data safety states.
 * Renders nothing when connected to the production Supabase project.
 */
export function StagingBanner() {
  const env = supabaseEnvStatus()
  const banner = appBannerState(env.configured, isStagingEnvironment())

  if (banner?.kind === "offline") {
    return (
      <div
        role={banner.role}
        aria-label={banner.ariaLabel}
        className="sticky top-0 z-50 flex shrink-0 items-center justify-center gap-2 bg-sky-700 px-4 py-2 text-center text-sm font-semibold text-white shadow-sm"
      >
        <span
          aria-hidden
          className="inline-block h-2.5 w-2.5 rounded-full bg-white"
        />
        {banner.message}
      </div>
    )
  }

  if (banner?.kind !== "staging") return null

  return (
    <div
      role={banner.role}
      aria-label={banner.ariaLabel}
      className="sticky top-0 z-50 flex shrink-0 items-center justify-center gap-2 bg-amber-400 px-4 py-1 text-center text-xs font-semibold uppercase tracking-wide text-amber-950 shadow-sm"
    >
      <span
        aria-hidden
        className="inline-block h-2 w-2 rounded-full bg-amber-950/70"
      />
      {banner.message}
    </div>
  )
}
