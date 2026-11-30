"use client"

import * as React from "react"
import { FileDown, FileText, Printer, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  buildClientInvoicePdf,
  clientInvoicePdfFilename,
  type PdfInvoiceInput,
} from "@/lib/client-invoice-pdf"

type PreparedPdf = {
  url: string
  filename: string
  fingerprint: string
}

export function ClientInvoicePdfPreview({
  input,
  inputError,
}: {
  input: PdfInvoiceInput | null
  inputError?: string | null
}) {
  const fingerprint = React.useMemo(() => input ? JSON.stringify(input) : "", [input])
  const latestInputRef = React.useRef(input)
  const latestFingerprintRef = React.useRef(fingerprint)
  const currentUrlRef = React.useRef<string | null>(null)
  const generationRef = React.useRef(0)
  const initialBuildStartedRef = React.useRef(false)
  const [prepared, setPrepared] = React.useState<PreparedPdf | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const stale = Boolean(prepared && prepared.fingerprint !== fingerprint)

  React.useEffect(() => {
    latestInputRef.current = input
    latestFingerprintRef.current = fingerprint
  }, [fingerprint, input])

  const buildPreview = React.useCallback(async () => {
    const buildInput = latestInputRef.current
    if (!buildInput) return
    const buildFingerprint = latestFingerprintRef.current
    const generation = generationRef.current + 1
    generationRef.current = generation
    setLoading(true)
    setError(null)

    try {
      const document = await buildClientInvoicePdf(buildInput)
      const blob = document.output("blob")
      if (generationRef.current !== generation) return

      const url = URL.createObjectURL(blob)
      const previousUrl = currentUrlRef.current
      currentUrlRef.current = url
      setPrepared({
        url,
        filename: clientInvoicePdfFilename(buildInput),
        fingerprint: buildFingerprint,
      })
      if (previousUrl) URL.revokeObjectURL(previousUrl)
    } catch (buildError) {
      if (generationRef.current !== generation) return
      console.error(buildError)
      setError("The invoice preview could not be generated.")
    } finally {
      if (generationRef.current === generation) setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (!input || initialBuildStartedRef.current) return
    initialBuildStartedRef.current = true
    void buildPreview()
  }, [buildPreview, input])

  React.useEffect(
    () => () => {
      generationRef.current += 1
      if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current)
    },
    []
  )

  const canDownload = Boolean(prepared && !stale && !loading && input?.invoice.number.trim())

  function download() {
    if (!prepared || !canDownload) return
    const anchor = document.createElement("a")
    anchor.href = prepared.url
    anchor.download = prepared.filename
    anchor.click()
  }

  function print() {
    if (!prepared || stale || loading) return
    window.open(prepared.url, "_blank", "noopener,noreferrer")
  }

  return (
    <section className="mt-4 overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white dark:border-[#27272a] dark:bg-[#131316]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3 dark:border-[#27272a] dark:bg-[#18181b]">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#27272a] dark:text-[#f4f4f5]">
            <FileText className="size-4" />
            Invoice PDF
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
            Preview, print, and download use the same generated PDF file.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void buildPreview()} disabled={loading || !input}>
            <RefreshCw data-icon="inline-start" className={loading ? "animate-spin" : undefined} />
            {loading ? "Generating" : "Refresh preview"}
          </Button>
          <Button size="sm" variant="outline" onClick={print} disabled={!prepared || stale || loading}>
            <Printer data-icon="inline-start" />
            Print
          </Button>
          <Button size="sm" onClick={download} disabled={!canDownload} title={!input?.invoice.number.trim() ? "Enter an invoice number before downloading" : undefined}>
            <FileDown data-icon="inline-start" />
            Download PDF
          </Button>
        </div>
      </div>

      {inputError ? (
        <div className="mx-4 mt-4 rounded-lg border border-[#fed7aa] bg-[#fff7ed] px-4 py-3 text-xs text-[#9a3412] dark:border-[#9a3412] dark:bg-[#431407] dark:text-[#fdba74]">
          <div className="font-bold">Bill-to details unavailable</div>
          <div className="mt-1">{inputError} The invoice can still be previewed and downloaded without that block.</div>
        </div>
      ) : null}

      {error ? (
        <div className="m-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-4 py-5 text-xs text-[#991b1b] dark:border-[#7f1d1d] dark:bg-[#450a0a] dark:text-[#fecaca]">
          <div className="font-bold">Preview unavailable</div>
          <div className="mt-1">{error} Use Refresh preview to try again.</div>
        </div>
      ) : !input ? (
        <div className="flex h-[240px] items-center justify-center text-xs font-semibold text-[#71717a] dark:text-[#a1a1aa]">
          Loading customer billing details...
        </div>
      ) : loading && !prepared ? (
        <div className="flex h-[520px] items-center justify-center text-xs font-semibold text-[#71717a] dark:text-[#a1a1aa]">
          Generating invoice preview...
        </div>
      ) : prepared ? (
        <iframe title="Invoice PDF preview" src={prepared.url} className="h-[720px] w-full bg-white" />
      ) : (
        <div className="flex h-[320px] items-center justify-center text-xs text-[#71717a] dark:text-[#a1a1aa]">
          No PDF preview is available yet.
        </div>
      )}
    </section>
  )
}
