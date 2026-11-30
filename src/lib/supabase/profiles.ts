import type { SupabaseClient } from "@supabase/supabase-js"

import type { AppRole, Database } from "@/lib/supabase/types"

type Supabase = SupabaseClient<Database>

export type ProfileRecord = {
  id: string
  email: string
  fullName: string | null
  role: AppRole
  updatedAt: string
}

/**
 * Lists all user profiles. RLS ("profiles are visible to self and admins")
 * returns every row for an admin session and only the caller's own row otherwise.
 */
export async function listProfiles(supabase: Supabase): Promise<ProfileRecord[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, updated_at")
    .order("email", { ascending: true })

  if (error) throw error

  return (data ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    updatedAt: row.updated_at,
  }))
}

/**
 * Updates a user's role. Only succeeds for an admin session (RLS
 * "admins update profiles"); a non-admin call is rejected by the database.
 */
export async function updateProfileRole(supabase: Supabase, id: string, role: AppRole): Promise<void> {
  const { error } = await supabase.from("profiles").update({ role }).eq("id", id)
  if (error) throw error
}
