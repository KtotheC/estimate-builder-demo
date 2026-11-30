export type AppEnvironmentName = "local" | "staging" | "production"

export type AppBannerState =
  | {
      kind: "offline"
      role: "status"
      ariaLabel: string
      message: string
    }
  | {
      kind: "staging"
      role: "status"
      ariaLabel: string
      message: string
    }
  | null

export function appEnvironmentName(supabaseConfigured: boolean, staging: boolean): AppEnvironmentName {
  if (!supabaseConfigured) return "local"
  return staging ? "staging" : "production"
}

export function appBannerState(supabaseConfigured: boolean, staging: boolean): AppBannerState {
  if (!supabaseConfigured) {
    return {
      kind: "offline",
      role: "status",
      ariaLabel: "Demo mode",
      message: "Demo mode: sample data only, saved in this browser",
    }
  }

  if (staging) {
    return {
      kind: "staging",
      role: "status",
      ariaLabel: "Staging environment",
      message: "Staging Environment - data here is not production",
    }
  }

  return null
}
