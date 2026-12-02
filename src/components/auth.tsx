"use client"

import * as React from "react"
import { LogIn, LogOut } from "lucide-react"
import type { Session } from "@supabase/supabase-js"

import { Button } from "@/components/ui/button"
import { hasReviewerAdminAccess } from "@/lib/reviewer-admin-access"
import { getBrowserSupabaseClient, supabaseEnvStatus } from "@/lib/supabase/browser"
import type { AppRole } from "@/lib/supabase/types"
import { cn } from "@/lib/utils"

type AuthState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; session: Session }

type Profile = { role: AppRole; full_name: string | null; email: string }

type AuthContextValue = {
  state: AuthState
  profile: Profile | null
  role: AppRole | null
  pending: boolean
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

// The sidebar footer is hardcoded to the light palette (see LeftNav), so match it here.
const navFooterButton =
  "flex w-full items-center justify-between gap-2 rounded-md border border-[#e4e4e7] bg-white px-2.5 py-2 text-xs font-semibold text-[#52525b] transition hover:bg-[#f4f4f5] disabled:pointer-events-none disabled:opacity-60"

const AuthContext = React.createContext<AuthContextValue | null>(null)

export function useAuth() {
  const value = React.useContext(AuthContext)
  if (!value) throw new Error("useAuth must be used within <AuthProvider>")
  return value
}

/**
 * Tracks the Supabase auth session (OAuth sign-in) and the signed-in
 * user's role from `public.profiles`. Relies on the browser client's PKCE flow
 * (`detectSessionInUrl`) to finish the redirect handshake — no server callback
 * route is needed for this SPA.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Env vars are inlined at build time, so `configured` is identical on the server
  // and the first client render — deterministic, so the gate never mismatches on hydration.
  const [state, setState] = React.useState<AuthState>(() =>
    supabaseEnvStatus().configured ? { status: "loading" } : { status: "unconfigured" }
  )
  const [profile, setProfile] = React.useState<Profile | null>(null)
  const [pending, setPending] = React.useState(false)

  React.useEffect(() => {
    const supabase = getBrowserSupabaseClient()
    if (!supabase) return

    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setState(
        data.session ? { status: "signed-in", session: data.session } : { status: "signed-out" }
      )
    })

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState(session ? { status: "signed-in", session } : { status: "signed-out" })
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const userId = state.status === "signed-in" ? state.session.user.id : null

  React.useEffect(() => {
    if (!userId) return
    const supabase = getBrowserSupabaseClient()
    if (!supabase) return

    let active = true
    supabase
      .from("profiles")
      .select("role, full_name, email")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error("Failed to load profile role", error)
          return
        }
        setProfile(data)
      })

    return () => {
      active = false
    }
  }, [userId])

  const signIn = React.useCallback(async () => {
    const supabase = getBrowserSupabaseClient()
    if (!supabase) return
    setPending(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "azure",
      options: {
        scopes: "email",
        // Must be in the project's Authentication → URL Configuration allowlist.
        redirectTo: window.location.origin,
      },
    })
    // On success the browser navigates to the identity provider, so `pending` only clears on failure.
    if (error) {
      console.error("Sign-in failed", error)
      setPending(false)
    }
  }, [])

  const signOut = React.useCallback(async () => {
    const supabase = getBrowserSupabaseClient()
    if (!supabase) return
    setPending(true)
    const { error } = await supabase.auth.signOut()
    if (error) console.error("Sign-out failed", error)
    setPending(false)
  }, [])

  const value = React.useMemo<AuthContextValue>(
    () => ({
      state,
      profile,
      // Ignore a stale profile from a previous session when not signed in.
      role: state.status === "signed-in" ? profile?.role ?? null : null,
      pending,
      signIn,
      signOut,
    }),
    [state, profile, pending, signIn, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/**
 * Blocks the app behind a sign-in screen until authenticated. When Supabase env
 * is absent the app renders through and keeps working on local defaults, matching
 * how the admin pricing panel degrades.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { state, pending, signIn } = useAuth()

  if (state.status === "signed-in" || state.status === "unconfigured") {
    return <>{children}</>
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 bg-[#f4f4f5] px-6 dark:bg-[#09090b]">
      <div className="flex flex-col items-center gap-3">
        <div className="flex h-11 min-w-11 items-center justify-center rounded-lg border-[1.5px] border-[#b9342f] px-2.5 text-sm font-extrabold text-[#b9342f]">
          Demo
        </div>
        <div className="text-center">
          <div className="text-base font-bold text-[#18181b] dark:text-[#f4f4f5]">Estimate Builder</div>
          <div className="text-xs text-[#71717a]">Sign in to continue</div>
        </div>
      </div>

      {state.status === "loading" ? (
        <div className="text-xs text-[#a1a1aa]">Checking your session…</div>
      ) : (
        <Button onClick={signIn} disabled={pending}>
          <LogIn data-icon="inline-start" />
          {pending ? "Redirecting…" : "Sign in with your work account"}
        </Button>
      )}
    </div>
  )
}

/**
 * Renders children only for admins. When Supabase env is absent (no auth at all),
 * it renders through so local/demo mode keeps access to its own admin tools.
 */
export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { state, role } = useAuth()
  if (role === "admin" || state.status === "unconfigured") return <>{children}</>
  return (
    <div className="px-[22px] py-6">
      <div className="rounded-lg border border-[#ececef] bg-white p-6 text-sm text-[#71717a] dark:border-[#26262b] dark:bg-[#131316]">
        You need the <strong>Admin</strong> role to view this page.
      </div>
    </div>
  )
}

/** Renders reviewer-only admin views only when both the signed-in identity and current role match. */
export function ReviewerAdminOnly({ children }: { children: React.ReactNode }) {
  const { state, role } = useAuth()
  const email = state.status === "signed-in" ? state.session.user.email : null
  if (hasReviewerAdminAccess(role, email)) return <>{children}</>
  return (
    <div className="px-[22px] py-6">
      <div className="rounded-lg border border-[#ececef] bg-white p-6 text-sm text-[#71717a] dark:border-[#26262b] dark:bg-[#131316]">
        This page is available only to the reviewer&apos;s Admin profile.
      </div>
    </div>
  )
}

/** Signed-in identity, role badge, and sign-out for the sidebar footer. */
export function AuthPanel() {
  const { state, role, profile, pending, signOut } = useAuth()

  if (state.status !== "signed-in") return null

  const user = state.session.user
  const meta = user.user_metadata ?? {}
  const displayName =
    profile?.full_name ||
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    user.email ||
    "Signed in"
  const email = user.email ?? profile?.email ?? (typeof meta.email === "string" ? meta.email : "")
  const initial = displayName.trim().charAt(0).toUpperCase() || "?"

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 rounded-md border border-[#e4e4e7] bg-white px-2.5 py-1.5">
        <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#ecebff] text-[10px] font-bold text-[#4338ca]">
          {initial}
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[11px] font-semibold text-[#3f3f46]">{displayName}</div>
          {email && email !== displayName ? (
            <div className="truncate text-[10px] text-[#a1a1aa]">{email}</div>
          ) : null}
        </div>
        {role ? <RoleBadge role={role} /> : null}
      </div>
      <button
        type="button"
        onClick={signOut}
        disabled={pending}
        className={cn(navFooterButton, "text-[#71717a]")}
      >
        <span>Sign out</span>
        <LogOut className="size-4" />
      </button>
    </div>
  )
}

function RoleBadge({ role }: { role: AppRole }) {
  const isAdmin = role === "admin"
  return (
    <span
      className={cn(
        "shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.3px]",
        isAdmin ? "bg-[#fee2e2] text-[#b91c1c]" : "bg-[#e0e7ff] text-[#4338ca]"
      )}
    >
      {isAdmin ? "Admin" : "Estimator"}
    </span>
  )
}
