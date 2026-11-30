import { createClient, type SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/lib/supabase/types"

let browserClient: SupabaseClient<Database> | null = null

/**
 * Supabase project URL for a staging environment, if you run one. When the app points at this
 * URL it shows the staging banner; any other configured URL is treated as production.
 */
export const STAGING_SUPABASE_URL = process.env.NEXT_PUBLIC_STAGING_SUPABASE_URL?.trim().replace(/\/$/, "") || null

export function supabaseEnvStatus() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  return {
    configured: Boolean(url && key),
    url,
    key,
  }
}

/** True when the app is pointed at the staging Supabase project. */
export function isStagingEnvironment() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "")
  return Boolean(STAGING_SUPABASE_URL) && url === STAGING_SUPABASE_URL
}

export function getBrowserSupabaseClient() {
  const env = supabaseEnvStatus()
  if (!env.configured || !env.url || !env.key) return null
  if (typeof window === "undefined") return null

  browserClient ??= createClient<Database>(env.url, env.key, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
    },
  })

  return browserClient
}
