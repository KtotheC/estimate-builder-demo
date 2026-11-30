"use client"

import * as React from "react"
import { RefreshCw, ShieldCheck } from "lucide-react"

import { useAuth } from "@/components/auth"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { listProfiles, updateProfileRole, type ProfileRecord } from "@/lib/supabase/profiles"
import type { AppRole } from "@/lib/supabase/types"
import { cn } from "@/lib/utils"

type LoadState = "loading" | "ready" | "error"

export function AdminUserRolesPage() {
  const { state, role } = useAuth()
  const currentUserId = state.status === "signed-in" ? state.session.user.id : null

  const [rows, setRows] = React.useState<ProfileRecord[]>([])
  const [loadState, setLoadState] = React.useState<LoadState>("loading")
  const [error, setError] = React.useState<string | null>(null)
  const [savingId, setSavingId] = React.useState<string | null>(null)

  // Synchronous body just kicks off the query; state only changes inside the
  // promise callbacks, so this is safe to call straight from the effect (an
  // admin session always has a configured client).
  const fetchProfiles = React.useCallback(() => {
    const supabase = getBrowserSupabaseClient()
    if (!supabase) return
    listProfiles(supabase)
      .then((profiles) => {
        setRows(profiles)
        setError(null)
        setLoadState("ready")
      })
      .catch((cause) => {
        console.error("Failed to load profiles", cause)
        setError(cause instanceof Error ? cause.message : "Couldn't load users.")
        setLoadState("error")
      })
  }, [])

  const reload = React.useCallback(() => {
    setLoadState("loading")
    setError(null)
    fetchProfiles()
  }, [fetchProfiles])

  React.useEffect(() => {
    if (role === "admin") fetchProfiles()
  }, [role, fetchProfiles])

  async function changeRole(profile: ProfileRecord, nextRole: AppRole) {
    if (nextRole === profile.role) return
    const supabase = getBrowserSupabaseClient()
    if (!supabase) return

    const previous = rows
    // Optimistic update.
    setRows((current) => current.map((row) => (row.id === profile.id ? { ...row, role: nextRole } : row)))
    setSavingId(profile.id)
    setError(null)
    try {
      await updateProfileRole(supabase, profile.id, nextRole)
    } catch (cause) {
      console.error("Failed to update role", cause)
      setError(`Couldn't update ${profile.email}. ${cause instanceof Error ? cause.message : ""}`.trim())
      setRows(previous) // roll back
    } finally {
      setSavingId(null)
    }
  }

  if (role !== "admin") {
    return (
      <Shell>
        <div className="rounded-lg border border-[#ececef] bg-white p-6 text-sm text-[#71717a] dark:border-[#26262b] dark:bg-[#131316]">
          You need the <strong>Admin</strong> role to manage users.
        </div>
      </Shell>
    )
  }

  return (
    <Shell
      action={
        <Button variant="outline" size="sm" onClick={reload} disabled={loadState === "loading"}>
          <RefreshCw data-icon="inline-start" className={cn(loadState === "loading" && "animate-spin")} />
          Refresh
        </Button>
      }
    >
      {error ? (
        <div className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="rounded-lg border border-[#ececef] bg-white dark:border-[#26262b] dark:bg-[#131316]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead className="w-[180px]">Role</TableHead>
              <TableHead className="w-[160px]">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loadState === "loading" ? (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-sm text-[#a1a1aa]">
                  Loading users…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-sm text-[#a1a1aa]">
                  No users found.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((profile) => {
                const isSelf = profile.id === currentUserId
                return (
                  <TableRow key={profile.id}>
                    <TableCell>
                      <div className="flex min-w-0 flex-col leading-tight">
                        <span className="truncate text-sm font-medium text-foreground">
                          {profile.fullName || profile.email}
                          {isSelf ? <span className="ml-1.5 text-[11px] font-normal text-[#a1a1aa]">(you)</span> : null}
                        </span>
                        {profile.fullName ? (
                          <span className="truncate text-xs text-[#a1a1aa]">{profile.email}</span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Select
                          value={profile.role}
                          onValueChange={(value) => void changeRole(profile, value as AppRole)}
                          disabled={isSelf || savingId === profile.id}
                        >
                          <SelectTrigger size="sm" className="w-[130px]">
                            <SelectValue>{(value) => (value === "admin" ? "Admin" : "Estimator")}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="admin">Admin</SelectItem>
                            <SelectItem value="estimator">Estimator</SelectItem>
                          </SelectContent>
                        </Select>
                        {isSelf ? <ShieldCheck className="size-3.5 text-[#a1a1aa]" aria-label="Your own role is locked" /> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-[#a1a1aa]">{formatUpdated(profile.updatedAt)}</TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <p className="mt-3 text-xs text-[#a1a1aa]">
        New users default to <strong>Estimator</strong> on first sign-in. You can&apos;t change your own role here —
        ask another admin, or use the Supabase SQL editor, to avoid locking yourself out.
      </p>
    </Shell>
  )
}

function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-[#ececef] bg-white px-[22px] py-4 dark:border-[#26262b] dark:bg-[#131316]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-foreground">Users &amp; roles</h1>
            <p className="text-xs text-[#a1a1aa]">Grant or revoke admin access for people who have signed in.</p>
          </div>
          {action}
        </div>
      </header>
      <div className="px-[22px] py-4">{children}</div>
    </>
  )
}

function formatUpdated(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}
