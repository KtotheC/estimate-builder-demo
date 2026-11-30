"use client"

import * as React from "react"
import { FileDown, FileText, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  buildClientEstimatePdf,
  clientEstimatePdfFilename,
  type PdfEstimateInput,
} from "@/lib/client-estimate-pdf"

export type ClientEstimatePdfPreviewStatus = {
  loading: boolean
  ready: boolean
  stale: boolean
  error: string | null
}

export type ClientEstimatePdfPreviewHandle = {
  download: () => void
}

type PreparedPdf = {
  url: string
  filename: string
  fingerprint: string
}

export const ClientEstimatePdfPreview = React.forwardRef<
  ClientEstimatePdfPreviewHandle,
  {
    input: PdfEstimateInput
    autoRefreshKey?: string
    onStatusChange?: (status: ClientEstimatePdfPreviewStatus) => void
  }
>(function ClientEstimatePdfPreview({ input, autoRefreshKey, onStatusChange }, ref) {
  const fingerprint = React.useMemo(() => JSON.stringify(input), [input])
  const latestInputRef = React.useRef(input)
  const latestFingerprintRef = React.useRef(fingerprint)
  const currentUrlRef = React.useRef<string | null>(null)
  const generationRef = React.useRef(0)
  const initialBuildStartedRef = React.useRef(false)
  const autoRefreshKeyRef = React.useRef(autoRefreshKey)
  const [prepared, setPrepared] = React.useState<PreparedPdf | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [stale, setStale] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  latestInputRef.current = input
  latestFingerprintRef.current = fingerprint

  const buildPreview = React.useCallback(async () => {
    const buildInput = latestInputRef.current
    const buildFingerprint = latestFingerprintRef.current
    const generation = generationRef.current + 1
    generationRef.current = generation
    setLoading(true)
    setError(null)

    try {
      const document = await buildClientEstimatePdf(buildInput)
      const blob = document.output("blob")
      if (generationRef.current !== generation) return

      const url = URL.createObjectURL(blob)
      const previousUrl = currentUrlRef.current
      currentUrlRef.current = url
      setPrepared({
        url,
        filename: clientEstimatePdfFilename(buildInput),
        fingerprint: buildFingerprint,
      })
      setStale(latestFingerprintRef.current !== buildFingerprint)
      if (previousUrl) URL.revokeObjectURL(previousUrl)
    } catch (buildError) {
      if (generationRef.current !== generation) return
      console.error(buildError)
      setError("The client estimate preview could not be generated.")
    } finally {
      if (generationRef.current === generation) setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (!initialBuildStartedRef.current) {
      initialBuildStartedRef.current = true
      void buildPreview()
      return
    }
    if (autoRefreshKeyRef.current === autoRefreshKey) return
    autoRefreshKeyRef.current = autoRefreshKey
    void buildPreview()
  }, [autoRefreshKey, buildPreview])

  React.useEffect(() => {
    if (!prepared) return
    setStale(prepared.fingerprint !== fingerprint)
  }, [fingerprint, prepared])

  React.useEffect(
    () => () => {
      generationRef.current += 1
      if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current)
    },
    []
  )

  const status = React.useMemo<ClientEstimatePdfPreviewStatus>(
    () => ({ loading, ready: Boolean(prepared), stale, error }),
    [error, loading, prepared, stale]
  )

  React.useEffect(() => {
    onStatusChange?.(status)
  }, [onStatusChange, status])

  const download = React.useCallback(() => {
    if (!prepared || stale || loading) return
    const anchor = document.createElement("a")
    anchor.href = prepared.url
    anchor.download = prepared.filename
    anchor.click()
  }, [loading, prepared, stale])

  React.useImperativeHandle(ref, () => ({ download }), [download])

  return (
    <section className="mt-3 max-w-6xl overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white dark:border-[#27272a] dark:bg-[#131316]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3 dark:border-[#27272a] dark:bg-[#18181b]">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#27272a] dark:text-[#f4f4f5]">
            <FileText className="size-4" />
            Client estimate PDF
            {stale ? (
              <span className="rounded-full border border-[#fed7aa] bg-[#fff7ed] px-2 py-0.5 text-[9px] font-extrabold uppercase text-[#c2410c] dark:border-[#9a3412] dark:bg-[#431407] dark:text-[#fdba74]">
                Preview out of date
              </span>
            ) : prepared ? (
              <span className="rounded-full border border-[#bbf7d0] bg-[#f0fdf4] px-2 py-0.5 text-[9px] font-extrabold uppercase text-[#15803d] dark:border-[#166534] dark:bg-[#052e16] dark:text-[#86efac]">
                Current
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-[11px] text-[#71717a] dark:text-[#a1a1aa]">
            Preview and download use the same generated PDF file.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void buildPreview()} disabled={loading}>
            <RefreshCw data-icon="inline-start" className={loading ? "animate-spin" : undefined} />
            {loading ? "Generating" : "Refresh preview"}
          </Button>
          <Button size="sm" onClick={download} disabled={!prepared || stale || loading}>
            <FileDown data-icon="inline-start" />
            Download PDF
          </Button>
        </div>
      </div>

      {error ? (
        <div className="m-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-4 py-5 text-xs text-[#991b1b] dark:border-[#7f1d1d] dark:bg-[#450a0a] dark:text-[#fecaca]">
          <div className="font-bold">Preview unavailable</div>
          <div className="mt-1">{error} Use Refresh preview to try again.</div>
        </div>
      ) : loading && !prepared ? (
        <div className="flex h-[520px] items-center justify-center text-xs font-semibold text-[#71717a] dark:text-[#a1a1aa]">
          Generating client estimate preview...
        </div>
      ) : prepared ? (
        <iframe
          title="Client estimate PDF preview"
          src={prepared.url}
          className="h-[720px] w-full bg-white"
        />
      ) : (
        <div className="flex h-[320px] items-center justify-center text-xs text-[#71717a] dark:text-[#a1a1aa]">
          No PDF preview is available yet.
        </div>
      )}
    </section>
  )
})
