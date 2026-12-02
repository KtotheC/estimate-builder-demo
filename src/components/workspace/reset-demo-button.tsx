"use client"

import { RotateCcw } from "lucide-react"

import { useAuth } from "@/components/auth"
import { resetDemoData } from "@/components/workspace/workspace-foundation"
import { cn } from "@/lib/utils"

/** Demo mode only: clears this app's saved browser data and reloads into the sample projects. */
export function ResetDemoButton({ className }: { className?: string }) {
  const { state } = useAuth()
  if (state.status !== "unconfigured") return null
  return (
    <button
      type="button"
      onClick={() => {
        if (window.confirm("Reset demo data? Everything you changed in this browser is replaced by the original sample projects.")) {
          resetDemoData()
        }
      }}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md border border-[#e4e4e7] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#52525b] hover:bg-[#f4f4f5]",
        className
      )}
    >
      <RotateCcw className="size-3.5" aria-hidden="true" />
      Reset demo data
    </button>
  )
}
