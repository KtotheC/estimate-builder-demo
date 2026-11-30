"use client"

import * as React from "react"
import { Archive, ArrowDown, ArrowUp, Building2, CheckCircle2, Copy, Package, Pencil, Plus, RotateCcw, Search, Tags, Trash2, Undo2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ADMIN_CATALOG_STORAGE_KEY } from "@/lib/admin-catalog-storage"
import {
  sanitizeNewCustomerTemplateVersion,
  selectNewCustomerTemplateVersion,
} from "@/lib/customer-template"
import {
  DEFAULT_EQUIPMENT_RATES,
  equipmentCategoryForRate,
  equipmentRateForNewCategory,
  equipmentRatesWithoutGroup,
  groupedEquipmentRates,
  moveEquipmentRateWithinCategory,
  nextEquipmentSortOrder,
  reassignEquipmentCategory,
  renameEquipmentCategory,
  type EquipmentAssetOwner,
  type EquipmentGroupId,
} from "@/lib/equipment-catalog"
import {
  DEFAULT_EXPENSE_RATES,
  roleRateForCode,
  type Currency,
  type PriceBook,
  type Role,
} from "@/lib/estimate-totals"
import {
  archivePriceBookVersion,
  createCustomerWithInitialDraft,
  deletePriceBookVersion,
  draftPriceBookFromActive,
  listAdminPricingCatalog,
  publishPriceBookDraft,
  restorePriceBookVersion,
  savePriceBookDraft,
  unpublishPriceBookVersion,
  updateCustomer,
  type AdminCustomerRecord,
  type AdminMarketPricingRecord,
  type AdminPriceBookRecord,
  type AdminPriceBookVersionRecord,
  type AdminSaveDraftInput,
  type RateCardMarket,
} from "@/lib/supabase/admin-pricing"
import { marketPricingForStorage } from "@/lib/price-book-rules"
import { getBrowserSupabaseClient, supabaseEnvStatus } from "@/lib/supabase/browser"
import type { PriceBookStatus } from "@/lib/supabase/types"
import { cn } from "@/lib/utils"

type AdminCatalogSource = "local" | "loading" | "supabase"
type AdminTab = "labor" | "equipment" | "rules"
type SaveState = "saved" | "saving" | "error"

const DEFAULT_CUSTOMER_ID = "default"
const DEMO_CLIENT_CUSTOMER_ID = "acme-events"
const DEFAULT_CUSTOMER_RATE_CARD_ID = "default-rate-card-us"

export function AdminCustomerPricingPage({
  customers,
  priceBooks,
  roleLibrary,
}: {
  customers: Array<{ id: string; name: string }>
  priceBooks: PriceBook[]
  roleLibrary: Role[]
}) {
  const env = supabaseEnvStatus()
  const supabaseClient = React.useMemo(() => getBrowserSupabaseClient(), [])
  const [catalogSource, setCatalogSource] = React.useState<AdminCatalogSource>(() => env.configured ? "loading" : "local")
  const [catalog, setCatalog] = React.useState<AdminCustomerRecord[]>(() =>
    readLocalCatalog() ?? buildLocalAdminCatalog(customers, priceBooks, roleLibrary)
  )
  const [query, setQuery] = React.useState("")
  const [selectedCustomerId, setSelectedCustomerId] = React.useState(() => catalog[0]?.id ?? "")
  const [selectedVersionId, setSelectedVersionId] = React.useState("")
  const [tab, setTab] = React.useState<AdminTab>("labor")
  const [market, setMarket] = React.useState<RateCardMarket>("US")
  const [remoteError, setRemoteError] = React.useState<string | null>(null)
  const [saveState, setSaveState] = React.useState<SaveState>("saved")
  // Version ids with a Supabase lifecycle call in flight — a second click while the
  // first is pending would re-fire the RPC and surface a false "not found" error.
  const inFlightVersionActionsRef = React.useRef(new Set<string>())
  const [lastSavedAt, setLastSavedAt] = React.useState("")
  const [dirtyVersionIds, setDirtyVersionIds] = React.useState<string[]>([])
  const [dirtyCustomerIds, setDirtyCustomerIds] = React.useState<string[]>([])

  React.useEffect(() => {
    const client = supabaseClient
    if (!client) return

    let cancelled = false
    listAdminPricingCatalog(client)
      .then((remoteCatalog) => {
        if (cancelled) return
        if (remoteCatalog.length) {
          const normalizedCatalog = withLocalCatalogDefaults(remoteCatalog)
          setCatalog(normalizedCatalog)
          setSelectedCustomerId(normalizedCatalog[0]?.id ?? "")
          setSelectedVersionId("")
          setCatalogSource("supabase")
        } else {
          setCatalogSource("local")
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setRemoteError(errorMessage(error, "Unable to load Supabase customers"))
        setCatalogSource("local")
      })

    return () => {
      cancelled = true
    }
  }, [supabaseClient])

  React.useEffect(() => {
    if (catalogSource !== "local") return
    writeLocalCatalog(catalog)
    const timer = window.setTimeout(() => {
      setSaveState("saved")
      setLastSavedAt(formatSavedAt(new Date()))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [catalog, catalogSource])

  const normalizedQuery = query.trim().toLowerCase()
  const visibleCustomers = normalizedQuery
    ? catalog.filter((customer) => {
        const cards = customer.priceBooks.flatMap((priceBook) => priceBook.versions.map((version) => `${priceBook.name} ${fiscalYearLabel(version.versionNumber)} ${version.status}`))
        return [customer.name, customer.defaultLocation ?? "", customer.billingContact ?? "", ...cards]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery)
      })
    : catalog

  const selectedCustomer = catalog.find((customer) => customer.id === selectedCustomerId) ?? catalog[0] ?? null
  const selectedPriceBook = selectedCustomer?.priceBooks[0] ?? null
  const selectedVersion = selectedPriceBook
    ? selectedPriceBook.versions.find((version) => version.id === selectedVersionId)
      ?? selectedPriceBook.versions.find((version) => version.status === "active")
      ?? selectedPriceBook.versions[0]
      ?? null
    : null
  const activeSelectedVersion = selectedPriceBook?.versions.find((version) => version.status === "active") ?? null
  const selectedMarketConfig = rateCardMarkets.find((item) => item.value === market) ?? rateCardMarkets[0]
  const selectedMarketVersion = selectedVersion ? marketVersionFor(selectedVersion, market) : null
  const canUseLocalWrites = catalogSource === "local"
  const canWriteSupabase = Boolean(catalogSource === "supabase" && supabaseClient)
  const canMutateCatalog = canUseLocalWrites || canWriteSupabase
  const canEditCustomerProfile = canMutateCatalog
  const canEditVersion = Boolean(canMutateCatalog && selectedVersion && selectedVersion.status !== "archived")
  const canDraftVersion = Boolean(canMutateCatalog && selectedPriceBook && activeSelectedVersion)
  const stats = catalogStats(catalog)

  function deleteDisabledReasonForVersion(version: AdminPriceBookVersionRecord) {
    if (version.estimateReferenceCount > 0) {
      return `${version.estimateReferenceCount} estimate${version.estimateReferenceCount === 1 ? " was" : "s were"} quoted on this card - archive it instead.`
    }
    if (version.status === "active") return "Active rate cards cannot be deleted - archive them instead."
    if (selectedPriceBook && selectedPriceBook.versions.length <= 1) return "A rate-card family must keep at least one fiscal-year card."
    return null
  }

  async function reloadSupabaseCatalog(selectVersionId?: string) {
    if (!supabaseClient) return
    setSaveState("saving")
    const remoteCatalog = withLocalCatalogDefaults(await listAdminPricingCatalog(supabaseClient))
    setCatalog(remoteCatalog)
    setCatalogSource("supabase")
    setRemoteError(null)
    if (selectVersionId) {
      const selection = findCatalogSelectionForVersion(remoteCatalog, selectVersionId)
      if (selection) {
        setSelectedCustomerId(selection.customerId)
        setSelectedVersionId(selection.versionId)
      }
    } else {
      setSelectedCustomerId((current) => remoteCatalog.some((customer) => customer.id === current) ? current : remoteCatalog[0]?.id ?? "")
      setSelectedVersionId((current) => current && findAdminVersionById(remoteCatalog, current) ? current : "")
    }
    setSaveState("saved")
    setLastSavedAt(formatSavedAt(new Date()))
  }

  function markVersionDirty(versionId: string) {
    if (!canWriteSupabase) return
    setDirtyVersionIds((current) => current.includes(versionId) ? current : [...current, versionId])
  }

  const saveSupabaseVersion = React.useCallback(async (version: AdminPriceBookVersionRecord) => {
    if (!supabaseClient || version.status === "archived") return
    await savePriceBookDraft(supabaseClient, adminSaveDraftInput(version))
  }, [supabaseClient])

  React.useEffect(() => {
    if (!canWriteSupabase || !dirtyVersionIds.length) return
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          setSaveState("saving")
          for (const versionId of dirtyVersionIds) {
            const version = findAdminVersionById(catalog, versionId)
            if (version && version.status !== "archived") await saveSupabaseVersion(version)
          }
          setDirtyVersionIds([])
          setSaveState("saved")
          setLastSavedAt(formatSavedAt(new Date()))
          setRemoteError(null)
        } catch (error) {
          setSaveState("error")
          setRemoteError(errorMessage(error, "Unable to save Supabase rate card"))
        }
      })()
    }, 650)

    return () => window.clearTimeout(timer)
  }, [canWriteSupabase, catalog, dirtyVersionIds, saveSupabaseVersion])

  React.useEffect(() => {
    if (!canWriteSupabase || !supabaseClient || !dirtyCustomerIds.length) return
    const customerIds = dirtyCustomerIds
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          setSaveState("saving")
          for (const customerId of customerIds) {
            const customer = catalog.find((candidate) => candidate.id === customerId)
            if (!customer) continue
            await updateCustomer(supabaseClient, {
              customerId: customer.id,
              name: customer.name,
              billingContact: customer.billingContact,
              billingEmail: customer.billingEmail,
              billingAddress: customer.billingAddress,
              invoiceBillTo: customer.invoiceBillTo,
              defaultLocation: customer.defaultLocation,
              notes: customer.notes,
            })
          }
          setDirtyCustomerIds((current) => current.filter((id) => !customerIds.includes(id)))
          setSaveState("saved")
          setLastSavedAt(formatSavedAt(new Date()))
          setRemoteError(null)
        } catch (error) {
          setSaveState("error")
          setRemoteError(errorMessage(error, "Unable to save Supabase customer profile"))
        }
      })()
    }, 650)

    return () => window.clearTimeout(timer)
  }, [canWriteSupabase, catalog, dirtyCustomerIds, supabaseClient])

  function updateCatalog(updater: React.SetStateAction<AdminCustomerRecord[]>) {
    if (!canMutateCatalog) return
    setSaveState("saving")
    setCatalog(updater)
  }

  function patchCustomer(customerId: string, patch: Partial<AdminCustomerRecord>) {
    if (!canEditCustomerProfile) return
    updateCatalog((current) => current.map((customer) => customer.id === customerId ? { ...customer, ...patch } : customer))
    if (canWriteSupabase) {
      setDirtyCustomerIds((current) => current.includes(customerId) ? current : [...current, customerId])
    }
  }

  function patchSelectedVersionWith(updater: (version: AdminPriceBookVersionRecord) => AdminPriceBookVersionRecord) {
    if (!canEditVersion || !selectedCustomer || !selectedPriceBook || !selectedVersion) return
    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id !== selectedPriceBook.id
                  ? priceBook
                  : {
                      ...priceBook,
                      versions: priceBook.versions.map((version) => version.id === selectedVersion.id ? updater(version) : version),
                    }
              ),
            }
      )
    )
    markVersionDirty(selectedVersion.id)
  }

  function patchSelectedMarketVersionWith(updater: (version: AdminPriceBookVersionRecord) => AdminPriceBookVersionRecord) {
    patchSelectedVersionWith((version) => updateVersionMarket(version, market, updater))
  }

  function addSelectedMarketRates() {
    if (!canEditVersion || !selectedVersion || market === "US" || selectedVersion.marketPricing?.[market]) return
    patchSelectedVersionWith((version) => addMarketPricingFromBase(version, market))
  }

  async function createCustomer() {
    if (!canMutateCatalog) return
    const newCustomerName = window.prompt("Customer name", "New customer")?.trim()
    if (!newCustomerName) return
    const templateVersion = selectNewCustomerTemplateVersion(catalog)
    const customerId = makeAdminId("customer")
    const priceBookId = makeAdminId("price-book")
    const versionId = makeAdminId("version")
    const clonedTemplate = templateVersion
      ? cloneVersion(templateVersion, { id: versionId, priceBookId, status: "draft", versionNumber: 27, notes: "Initial customer pricing draft." })
      : emptyVersion(versionId, priceBookId)
    const newCustomerVersion = sanitizeNewCustomerTemplateVersion(clonedTemplate)

    if (canWriteSupabase && supabaseClient) {
      try {
        setSaveState("saving")
        const remoteVersionId = await createCustomerWithInitialDraft(supabaseClient, {
          customer: {
            name: newCustomerName,
            billingContact: "",
            billingEmail: "",
            billingAddress: "",
            defaultLocation: "US",
            notes: "",
          },
          priceBook: {
            name: "Customer Rate Card",
            versionNumber: newCustomerVersion.versionNumber,
            effectiveDate: newCustomerVersion.effectiveDate,
            notes: newCustomerVersion.notes,
            rules: adminRulesForStorage(newCustomerVersion),
          },
          roleRates: newCustomerVersion.roleRates,
          equipmentRates: newCustomerVersion.equipmentRates,
          expensePolicies: newCustomerVersion.expensePolicies,
          taxPolicy: adminTaxPolicyInput(newCustomerVersion.taxPolicy),
        })
        await reloadSupabaseCatalog(typeof remoteVersionId === "string" ? remoteVersionId : undefined)
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to create Supabase customer"))
      }
      return
    }

    const nextCustomer: AdminCustomerRecord = {
      id: customerId,
      name: newCustomerName,
      billingContact: "",
      billingEmail: "",
      billingAddress: "",
      invoiceBillTo: "",
      defaultLocation: "US",
      notes: "",
      priceBooks: [
        {
          id: priceBookId,
          customerId,
          name: "Customer Rate Card",
          versions: [
            newCustomerVersion,
          ],
        },
      ],
    }
    updateCatalog((current) => [...current, nextCustomer])
    setSelectedCustomerId(customerId)
    setSelectedVersionId(versionId)
  }

  async function createDraftFromVersion(versionId?: string) {
    if (!canDraftVersion || !selectedCustomer || !selectedPriceBook) return
    const sourceVersion = (versionId ? selectedPriceBook.versions.find((version) => version.id === versionId) : null)
      ?? (selectedVersion?.status === "active" ? selectedVersion : null)
      ?? selectedPriceBook.versions.find((version) => version.status === "active")
    if (!sourceVersion || sourceVersion.status !== "active") return

    if (canWriteSupabase && supabaseClient) {
      try {
        setSaveState("saving")
        const remoteVersionId = await draftPriceBookFromActive(
          supabaseClient,
          sourceVersion.id,
          `Draft from ${fiscalYearLabel(sourceVersion.versionNumber)}`
        )
        await reloadSupabaseCatalog(typeof remoteVersionId === "string" ? remoteVersionId : undefined)
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to create Supabase draft"))
      }
      return
    }

    const nextVersionNumber = Math.max(0, ...selectedPriceBook.versions.map((version) => version.versionNumber)) + 1
    const nextVersion = cloneVersion(sourceVersion, {
      id: makeAdminId("version"),
      priceBookId: selectedPriceBook.id,
      status: "draft",
      versionNumber: nextVersionNumber,
      notes: `Draft from ${fiscalYearLabel(sourceVersion.versionNumber)}.`,
    })
    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id === selectedPriceBook.id
                  ? { ...priceBook, versions: [nextVersion, ...priceBook.versions] }
                  : priceBook
              ),
            }
      )
    )
    setSelectedVersionId(nextVersion.id)
  }

  async function createDraftFromActive() {
    await createDraftFromVersion()
  }

  async function publishVersion(versionId: string) {
    if (!selectedCustomer || !selectedPriceBook || !canMutateCatalog) return
    const targetVersion = selectedPriceBook.versions.find((version) => version.id === versionId)
    if (!targetVersion || targetVersion.status !== "draft") return
    if (inFlightVersionActionsRef.current.has(versionId)) return
    setSelectedVersionId(versionId)

    if (canWriteSupabase && supabaseClient) {
      inFlightVersionActionsRef.current.add(versionId)
      try {
        setSaveState("saving")
        await saveSupabaseVersion(targetVersion)
        await publishPriceBookDraft(supabaseClient, versionId)
        setDirtyVersionIds((current) => current.filter((id) => id !== versionId))
        await reloadSupabaseCatalog(versionId)
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to publish Supabase draft"))
      } finally {
        inFlightVersionActionsRef.current.delete(versionId)
      }
      return
    }

    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id !== selectedPriceBook.id
                  ? priceBook
                  : {
                      ...priceBook,
                      versions: priceBook.versions.map((version) => ({
                        ...version,
                        // Other fiscal years stay active; retiring one is an explicit Archive.
                        status: version.id === versionId ? "active" : version.status,
                      })),
                    }
              ),
            }
      )
    )
  }

  async function unpublishVersion(versionId: string) {
    if (!selectedCustomer || !selectedPriceBook || !canMutateCatalog) return
    const targetVersion = selectedPriceBook.versions.find((version) => version.id === versionId)
    if (!targetVersion || targetVersion.status !== "active") return
    if (inFlightVersionActionsRef.current.has(versionId)) return

    const confirmed = window.confirm(
      `Unpublish ${fiscalYearLabel(targetVersion.versionNumber)}? It goes back to draft; other active fiscal years are unaffected.`
    )
    if (!confirmed) return
    setSelectedVersionId(versionId)

    if (canWriteSupabase && supabaseClient) {
      inFlightVersionActionsRef.current.add(versionId)
      try {
        setSaveState("saving")
        await unpublishPriceBookVersion(supabaseClient, versionId)
        await reloadSupabaseCatalog(versionId)
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to unpublish Supabase rate card"))
      } finally {
        inFlightVersionActionsRef.current.delete(versionId)
      }
      return
    }

    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id !== selectedPriceBook.id
                  ? priceBook
                  : {
                      ...priceBook,
                      versions: priceBook.versions.map((version) => ({
                        ...version,
                        status: version.id === versionId ? "draft" : version.status,
                      })),
                    }
              ),
            }
      )
    )
  }

  async function archiveVersion(versionId: string) {
    if (!selectedCustomer || !selectedPriceBook || !canMutateCatalog) return
    const targetVersion = selectedPriceBook.versions.find((version) => version.id === versionId)
    if (!targetVersion || targetVersion.status === "archived") return
    if (inFlightVersionActionsRef.current.has(versionId)) return

    const confirmed = window.confirm(
      `Archive ${fiscalYearLabel(targetVersion.versionNumber)}? PMs will no longer be able to choose it for new estimates until it is restored and published again.`
    )
    if (!confirmed) return
    setSelectedVersionId(versionId)

    if (canWriteSupabase && supabaseClient) {
      inFlightVersionActionsRef.current.add(versionId)
      try {
        setSaveState("saving")
        // Flush pending edits first (the debounced autosave skips archived versions, so
        // an edit made just before Archive would otherwise be silently lost).
        await saveSupabaseVersion(targetVersion)
        setDirtyVersionIds((current) => current.filter((id) => id !== versionId))
        await archivePriceBookVersion(supabaseClient, versionId)
        await reloadSupabaseCatalog(versionId)
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to archive Supabase rate card"))
      } finally {
        inFlightVersionActionsRef.current.delete(versionId)
      }
      return
    }

    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id !== selectedPriceBook.id
                  ? priceBook
                  : {
                      ...priceBook,
                      versions: priceBook.versions.map((version) =>
                        version.id === versionId ? { ...version, status: "archived" } : version
                      ),
                    }
              ),
            }
      )
    )
  }

  async function restoreVersion(versionId: string) {
    if (!selectedCustomer || !selectedPriceBook || !canMutateCatalog) return
    const targetVersion = selectedPriceBook.versions.find((version) => version.id === versionId)
    if (!targetVersion || targetVersion.status !== "archived") return
    if (inFlightVersionActionsRef.current.has(versionId)) return
    setSelectedVersionId(versionId)

    if (canWriteSupabase && supabaseClient) {
      inFlightVersionActionsRef.current.add(versionId)
      try {
        setSaveState("saving")
        await restorePriceBookVersion(supabaseClient, versionId)
        await reloadSupabaseCatalog(versionId)
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to restore Supabase rate card"))
      } finally {
        inFlightVersionActionsRef.current.delete(versionId)
      }
      return
    }

    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id !== selectedPriceBook.id
                  ? priceBook
                  : {
                      ...priceBook,
                      versions: priceBook.versions.map((version) =>
                        version.id === versionId ? { ...version, status: "draft" } : version
                      ),
                    }
              ),
            }
      )
    )
  }

  async function deleteVersion(versionId: string) {
    if (!selectedCustomer || !selectedPriceBook || !canMutateCatalog) return
    const targetVersion = selectedPriceBook.versions.find((version) => version.id === versionId)
    if (!targetVersion || deleteDisabledReasonForVersion(targetVersion)) return
    if (inFlightVersionActionsRef.current.has(versionId)) return

    const confirmed = window.confirm(
      `Delete ${fiscalYearLabel(targetVersion.versionNumber)} from ${rateCardFamilyName(selectedPriceBook.name)}? This removes that fiscal-year card's labor and equipment rates.`
    )
    if (!confirmed) return
    setSelectedVersionId(versionId)

    if (canWriteSupabase && supabaseClient) {
      inFlightVersionActionsRef.current.add(versionId)
      try {
        setSaveState("saving")
        await deletePriceBookVersion(supabaseClient, versionId)
        setDirtyVersionIds((current) => current.filter((id) => id !== versionId))
        await reloadSupabaseCatalog()
      } catch (error) {
        setSaveState("error")
        setRemoteError(errorMessage(error, "Unable to delete Supabase rate card"))
      } finally {
        inFlightVersionActionsRef.current.delete(versionId)
      }
      return
    }

    const nextVersion = selectedPriceBook.versions.find((version) => version.id !== versionId && version.status === "active")
      ?? selectedPriceBook.versions.find((version) => version.id !== versionId)
      ?? null

    updateCatalog((current) =>
      current.map((customer) =>
        customer.id !== selectedCustomer.id
          ? customer
          : {
              ...customer,
              priceBooks: customer.priceBooks.map((priceBook) =>
                priceBook.id !== selectedPriceBook.id
                  ? priceBook
                  : {
                      ...priceBook,
                      versions: priceBook.versions.filter((version) => version.id !== versionId),
                    }
              ),
            }
      )
    )
    setSelectedVersionId(nextVersion?.id ?? "")
  }

  return (
    <section className="flex min-h-screen flex-col bg-[#f7f7f8]">
      <header className="border-b border-[#ececef] bg-white px-[22px] py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-[#a1a1aa]">Admin</div>
            <h1 className="text-lg font-bold text-[#18181b]">Customers & pricing</h1>
            <div className="mt-1 max-w-4xl text-xs text-[#71717a]">
              Customer-owned fiscal-year rate cards with draft, active, and archived lifecycle states.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <SaveStatusPill source={catalogSource} state={saveState} lastSavedAt={lastSavedAt} />
            <span className={cn(
              "rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase",
              catalogSource === "supabase"
                ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                : "border-[#fde68a] bg-[#fef9c3] text-[#a16207]"
            )}>
              {catalogSource === "loading" ? "Loading Supabase" : catalogSource === "supabase" ? "Supabase catalog" : "Local admin"}
            </span>
            <Button size="sm" onClick={createCustomer} disabled={!canMutateCatalog}>
              <Plus data-icon="inline-start" />
              Customer
            </Button>
          </div>
        </div>
      </header>

      <div className="min-w-0 flex-1 px-[22px] py-3">
        <div className="mb-4 grid gap-2 lg:grid-cols-4">
          <AdminMetric label="Customers" value={String(stats.customers)} icon={<Building2 />} />
          <AdminMetric label="Rate cards" value={String(stats.priceBooks)} icon={<Tags />} />
          <AdminMetric label="Draft FY cards" value={String(stats.drafts)} icon={<Copy />} />
          <AdminMetric label="Active FY cards" value={String(stats.active)} icon={<CheckCircle2 />} strong />
        </div>

        {remoteError ? (
          <div className="mb-4 rounded-[10px] border border-[#fed7aa] bg-[#fff7ed] px-4 py-3 text-xs text-[#9a3412]">
            Supabase action failed: {remoteError}
          </div>
        ) : null}

        <div className="grid min-h-[680px] gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="overflow-hidden rounded-[12px] border border-[#d4d4d8] bg-white">
            <div className="border-b border-[#ececef] px-3 py-3">
              <div className="text-xs font-bold text-[#18181b]">Customers</div>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-[#a1a1aa]" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search customers..."
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </div>
            <div className="max-h-[620px] overflow-y-auto p-2">
              {visibleCustomers.map((customer) => {
                const isSelected = customer.id === selectedCustomer?.id
                const activeVersion = firstActiveVersion(customer)
                const draftCount = customer.priceBooks.reduce(
                  (sum, priceBook) => sum + priceBook.versions.filter((version) => version.status === "draft").length,
                  0
                )
                return (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomerId(customer.id)
                      setSelectedVersionId("")
                    }}
                    className={cn(
                      "mb-1.5 flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition",
                      isSelected ? "border-[#c7d2fe] bg-[#eef2ff]" : "border-transparent hover:border-[#e4e4e7] hover:bg-[#fafafa]"
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-extrabold text-[#18181b]">{customer.name}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-[#71717a]">
                        {activeVersion ? `Active ${fiscalYearLabel(activeVersion.versionNumber)}` : "No active fiscal year"}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full border border-[#e4e4e7] bg-white px-2 py-0.5 text-[10px] font-bold text-[#71717a]">
                      {draftCount} draft
                    </span>
                  </button>
                )
              })}
              {!visibleCustomers.length ? (
                <div className="px-3 py-8 text-center text-xs text-[#71717a]">No customers match this search.</div>
              ) : null}
            </div>
          </aside>

          {selectedCustomer && selectedPriceBook && selectedVersion ? (
            <main className="grid min-w-0 gap-4">
              <div className="grid gap-4 2xl:grid-cols-[.9fr_1.1fr]">
                <CustomerProfilePanel
                  customer={selectedCustomer}
                  readOnly={!canEditCustomerProfile}
                  onPatch={(patch) => patchCustomer(selectedCustomer.id, patch)}
                />
                <RateCardVersionPanel
                  priceBook={selectedPriceBook}
                  customerName={selectedCustomer.name}
                  selectedVersion={selectedVersion}
                  catalogSource={catalogSource}
                  canDraft={canDraftVersion}
                  canMutate={canMutateCatalog}
                  onSelectVersion={setSelectedVersionId}
                  onDraftFromActive={createDraftFromActive}
                  onDraftFromVersion={(versionId) => { void createDraftFromVersion(versionId) }}
                  onPublishVersion={(versionId) => { void publishVersion(versionId) }}
                  onUnpublishVersion={(versionId) => { void unpublishVersion(versionId) }}
                  onArchiveVersion={(versionId) => { void archiveVersion(versionId) }}
                  onRestoreVersion={(versionId) => { void restoreVersion(versionId) }}
                  onDeleteVersion={(versionId) => { void deleteVersion(versionId) }}
                  deleteDisabledReasonForVersion={deleteDisabledReasonForVersion}
                />
              </div>

              <div className="overflow-hidden rounded-[12px] border border-[#d4d4d8] bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ececef] bg-[#fafafa] px-4 py-2.5">
                  <div>
                    <div className="text-sm font-extrabold text-[#18181b]">{rateCardEditorTitle(selectedCustomer.name, selectedPriceBook.name)}</div>
                    <div className="mt-0.5 text-[11px] text-[#71717a]">
                      {fiscalYearLabel(selectedVersion.versionNumber)} · {selectedVersion.status} · {selectedMarketConfig.office} · {selectedMarketConfig.currency}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#d4d4d8] bg-white p-1">
                      {rateCardMarkets.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => setMarket(item.value)}
                          className={cn(
                            "rounded-md px-2.5 py-1 text-[11px] font-bold transition",
                            market === item.value ? "bg-[#18181b] text-white" : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#27272a]"
                          )}
                        >
                          {item.label} · {currencySymbol(item.currency)}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#e4e4e7] bg-white p-1">
                      {adminTabs.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => setTab(item.value)}
                          className={cn(
                            "rounded-md px-2.5 py-1 text-[11px] font-bold transition",
                            tab === item.value ? "bg-[#18181b] text-white" : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#27272a]"
                          )}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {!selectedMarketVersion ? (
                  <MarketRatesEmptyState market={market} canEdit={canEditVersion} onAdd={addSelectedMarketRates} />
                ) : tab === "labor" ? (
                  <LaborRatesEditor version={selectedMarketVersion} market={market} currency={selectedMarketConfig.currency} canEdit={canEditVersion} onPatch={patchSelectedMarketVersionWith} />
                ) : tab === "equipment" ? (
                  <EquipmentRatesEditor
                    version={selectedMarketVersion}
                    market={market}
                    currency={selectedMarketConfig.currency}
                    canEdit={canEditVersion}
                    customerName={selectedCustomer.name}
                    onPatch={patchSelectedMarketVersionWith}
                  />
                ) : (
                  <RulesEditor
                    key={`${selectedMarketVersion.id}-${market}`}
                    version={selectedMarketVersion}
                    market={market}
                    currency={selectedMarketConfig.currency}
                    canEdit={canEditVersion}
                    customerName={selectedCustomer.name}
                    onPatch={patchSelectedMarketVersionWith}
                  />
                )}
              </div>
            </main>
          ) : (
            <main className="rounded-[12px] border border-[#d4d4d8] bg-white px-6 py-12 text-center text-sm text-[#71717a]">
              Add a customer to start building customer-owned pricing.
            </main>
          )}
        </div>
      </div>
    </section>
  )
}

const adminTabs: Array<{ value: AdminTab; label: string }> = [
  { value: "labor", label: "Labor" },
  { value: "equipment", label: "Equipment" },
  { value: "rules", label: "Rules" },
]

const rateCardMarkets: Array<{ value: RateCardMarket; label: string; office: string; currency: Currency }> = [
  { value: "US", label: "US", office: "US office", currency: "USD" },
  { value: "UK", label: "UK", office: "UK office", currency: "GBP" },
]

function fiscalYearLabel(versionNumber: number) {
  return versionNumber >= 20 ? `FY${versionNumber}` : `v${versionNumber}`
}

function rateCardFamilyName(name: string) {
  return name.replace(/\s*\bFY\d{2}\b/i, "").replace(/\s{2,}/g, " ").trim() || name
}

function rateCardEditorTitle(customerName: string, priceBookName: string) {
  const customer = customerName.trim() || "Customer"
  const priceBook = rateCardFamilyName(priceBookName)
  return priceBook.toLocaleLowerCase().startsWith(customer.toLocaleLowerCase())
    ? priceBook
    : `${customer} · ${priceBook}`
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>
    const message = typeof record.message === "string" ? record.message.trim() : ""
    const details = typeof record.details === "string" ? record.details.trim() : ""
    if (message && details && !message.includes(details)) return `${message}: ${details}`
    if (message) return message
    if (details) return details
  }
  return fallback
}

function findCatalogSelectionForVersion(catalog: AdminCustomerRecord[], versionId: string) {
  for (const customer of catalog) {
    for (const priceBook of customer.priceBooks) {
      if (priceBook.versions.some((version) => version.id === versionId)) {
        return { customerId: customer.id, versionId }
      }
    }
  }
  return null
}

function findAdminVersionById(catalog: AdminCustomerRecord[], versionId: string) {
  for (const customer of catalog) {
    for (const priceBook of customer.priceBooks) {
      const version = priceBook.versions.find((candidate) => candidate.id === versionId)
      if (version) return version
    }
  }
  return null
}

function adminTaxPolicyInput(taxPolicy: AdminPriceBookVersionRecord["taxPolicy"]): AdminSaveDraftInput["taxPolicy"] {
  if (!taxPolicy) return null
  return {
    locationLabel: taxPolicy.locationLabel,
    boRate: taxPolicy.boRate,
    boLabor: taxPolicy.boLabor,
    boLogistics: taxPolicy.boLogistics,
    boEquipment: taxPolicy.boEquipment,
    boShipping: taxPolicy.boShipping,
    equipmentTaxRate: taxPolicy.equipmentTaxRate,
  }
}

function adminSaveDraftInput(version: AdminPriceBookVersionRecord): AdminSaveDraftInput {
  return {
    versionId: version.id,
    effectiveDate: version.effectiveDate,
    notes: version.notes,
    rules: adminRulesForStorage(version),
    roleRates: version.roleRates,
    equipmentRates: version.equipmentRates,
    expensePolicies: version.expensePolicies,
    taxPolicy: adminTaxPolicyInput(version.taxPolicy),
  }
}

function adminRulesForStorage(version: AdminPriceBookVersionRecord) {
  // Non-US cards ride along inside `rules`; the RPC writes that jsonb verbatim.
  return { ...version.rules, marketPricing: marketPricingForStorage(version.marketPricing) }
}

function AdminMetric({ label, value, icon, strong }: { label: string; value: string; icon: React.ReactNode; strong?: boolean }) {
  return (
    <div className={cn("rounded-[10px] border border-[#e4e4e7] bg-white px-3 py-2.5", strong && "bg-[#18181b] text-white")}>
      <div className="flex items-center justify-between gap-3">
        <div className={cn("text-[9px] font-bold uppercase tracking-[0.4px] text-[#a1a1aa]", strong && "text-white/60")}>{label}</div>
        <div className={cn("text-[#a1a1aa] [&_svg]:size-4", strong && "text-white/70")}>{icon}</div>
      </div>
      <div className="mt-1 text-lg font-extrabold tabular-nums">{value}</div>
    </div>
  )
}

function SaveStatusPill({
  source,
  state,
  lastSavedAt,
}: {
  source: AdminCatalogSource
  state: SaveState
  lastSavedAt: string
}) {
  if (source === "loading") {
    return (
      <span className="rounded-full border border-[#e4e4e7] bg-white px-2.5 py-1 text-[10px] font-bold uppercase text-[#71717a]">
        Loading pricing
      </span>
    )
  }

  // A failed save must never read as saved — the edit only exists in this browser tab.
  if (state === "error") {
    return (
      <span className="rounded-full border border-[#fecaca] bg-[#fef2f2] px-2.5 py-1 text-[10px] font-bold uppercase text-[#b91c1c]">
        Not saved
      </span>
    )
  }

  if (source === "supabase") {
    return (
      <span className="rounded-full border border-[#c7d2fe] bg-[#eef2ff] px-2.5 py-1 text-[10px] font-bold uppercase text-[#4338ca]">
        {state === "saving" ? "Saving Supabase..." : lastSavedAt ? `Supabase saved ${lastSavedAt}` : "Supabase saved"}
      </span>
    )
  }

  return (
    <span className={cn(
      "rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase",
      state === "saving"
        ? "border-[#fde68a] bg-[#fef9c3] text-[#a16207]"
        : "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
    )}>
      {state === "saving" ? "Saving..." : lastSavedAt ? `Saved locally ${lastSavedAt}` : "Saved locally"}
    </span>
  )
}

function CustomerProfilePanel({
  customer,
  readOnly,
  onPatch,
}: {
  customer: AdminCustomerRecord
  readOnly: boolean
  onPatch: (patch: Partial<AdminCustomerRecord>) => void
}) {
  return (
    <section className="overflow-hidden rounded-[12px] border border-[#d4d4d8] bg-white">
      <div className="border-b border-[#ececef] bg-[#fafafa] px-4 py-3">
        <div className="text-xs font-bold">Customer profile</div>
        <div className="mt-0.5 text-[11px] text-[#71717a]">Customer defaults used when a PM starts an estimate.</div>
      </div>
      <div className="grid gap-3 p-4 md:grid-cols-2">
        <AdminField label="Customer name" value={customer.name} disabled={readOnly} onChange={(name) => onPatch({ name })} />
        <AdminField label="Default location" value={customer.defaultLocation ?? ""} disabled={readOnly} onChange={(defaultLocation) => onPatch({ defaultLocation })} />
        <AdminField label="Billing contact" value={customer.billingContact ?? ""} disabled={readOnly} onChange={(billingContact) => onPatch({ billingContact })} />
        <AdminField label="Billing email" value={customer.billingEmail ?? ""} disabled={readOnly} onChange={(billingEmail) => onPatch({ billingEmail })} />
        <AdminField className="md:col-span-2" label="Billing address" value={customer.billingAddress ?? ""} disabled={readOnly} onChange={(billingAddress) => onPatch({ billingAddress })} />
        <AdminTextArea
          className="md:col-span-2"
          label="Invoice customer address"
          value={customer.invoiceBillTo ?? ""}
          disabled={readOnly}
          onChange={(invoiceBillTo) => onPatch({ invoiceBillTo })}
        />
        <AdminField className="md:col-span-2" label="Notes" value={customer.notes ?? ""} disabled={readOnly} onChange={(notes) => onPatch({ notes })} />
      </div>
    </section>
  )
}

function RateCardVersionPanel({
  priceBook,
  customerName,
  selectedVersion,
  catalogSource,
  canDraft,
  canMutate,
  onSelectVersion,
  onDraftFromActive,
  onDraftFromVersion,
  onPublishVersion,
  onUnpublishVersion,
  onArchiveVersion,
  onRestoreVersion,
  onDeleteVersion,
  deleteDisabledReasonForVersion,
}: {
  priceBook: AdminPriceBookRecord
  customerName: string
  selectedVersion: AdminPriceBookVersionRecord
  catalogSource: AdminCatalogSource
  canDraft: boolean
  canMutate: boolean
  onSelectVersion: (versionId: string) => void
  onDraftFromActive: () => void
  onDraftFromVersion: (versionId: string) => void
  onPublishVersion: (versionId: string) => void
  onUnpublishVersion: (versionId: string) => void
  onArchiveVersion: (versionId: string) => void
  onRestoreVersion: (versionId: string) => void
  onDeleteVersion: (versionId: string) => void
  deleteDisabledReasonForVersion: (version: AdminPriceBookVersionRecord) => string | null
}) {
  const orderedVersions = [...priceBook.versions].sort(
    (left, right) => left.versionNumber - right.versionNumber
  )

  return (
    <section className="overflow-hidden rounded-[12px] border border-[#d4d4d8] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ececef] bg-[#fafafa] px-4 py-3">
        <div>
          <div className="text-xs font-bold">Fiscal-year rate cards</div>
          <div className="mt-0.5 text-[11px] text-[#71717a]">{rateCardEditorTitle(customerName, priceBook.name)}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="outline" onClick={onDraftFromActive} disabled={!canDraft}>
            <Copy data-icon="inline-start" />
            Draft from active
          </Button>
        </div>
      </div>
      <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
        {orderedVersions.map((version) => {
          const deleteReason = deleteDisabledReasonForVersion(version)
          const canDeleteVersion = canMutate && !deleteReason

          return (
            <div
              key={version.id}
              className={cn(
                "overflow-hidden rounded-[10px] border transition",
                version.id === selectedVersion.id ? "border-[#c7d2fe] bg-[#eef2ff]" : "border-[#e4e4e7] bg-white hover:bg-[#fafafa]"
              )}
            >
              <button
                type="button"
                onClick={() => onSelectVersion(version.id)}
                className="block w-full px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#a5b4fc]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold">{fiscalYearLabel(version.versionNumber)}</div>
                  <StatusPill status={version.status} />
                </div>
                <div className="mt-1 text-[11px] text-[#71717a]">{version.effectiveDate ?? "No effective date"}</div>
                <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-[#52525b]">
                  <span>{version.roleRates.length} roles</span>
                  <span>{version.equipmentRates.length} rentals</span>
                  <span>{version.estimateReferenceCount} estimates</span>
                </div>
              </button>
              <div className="flex flex-wrap gap-1.5 border-t border-[#ececef] bg-white/70 px-3 py-2">
                {version.status === "draft" ? (
                  <>
                    <Button size="xs" onClick={() => onPublishVersion(version.id)} disabled={!canMutate}>
                      <CheckCircle2 data-icon="inline-start" />
                      Publish
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => onArchiveVersion(version.id)} disabled={!canMutate}>
                      <Archive data-icon="inline-start" />
                      Archive
                    </Button>
                    <span title={!canDeleteVersion && deleteReason ? deleteReason : undefined}>
                      <Button size="xs" variant="destructive" onClick={() => onDeleteVersion(version.id)} disabled={!canDeleteVersion}>
                        <Trash2 data-icon="inline-start" />
                        Delete
                      </Button>
                    </span>
                  </>
                ) : null}

                {version.status === "active" ? (
                  <>
                    <Button size="xs" variant="outline" onClick={() => onDraftFromVersion(version.id)} disabled={!canMutate}>
                      <Copy data-icon="inline-start" />
                      Draft copy
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => onUnpublishVersion(version.id)} disabled={!canMutate}>
                      <Undo2 data-icon="inline-start" />
                      Unpublish
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      className="text-[#a16207]"
                      onClick={() => onArchiveVersion(version.id)}
                      disabled={!canMutate}
                    >
                      <Archive data-icon="inline-start" />
                      Archive
                    </Button>
                  </>
                ) : null}

                {version.status === "archived" ? (
                  <>
                    <Button size="xs" onClick={() => onRestoreVersion(version.id)} disabled={!canMutate}>
                      <RotateCcw data-icon="inline-start" />
                      Restore
                    </Button>
                    <span title={!canDeleteVersion && deleteReason ? deleteReason : undefined}>
                      <Button size="xs" variant="destructive" onClick={() => onDeleteVersion(version.id)} disabled={!canDeleteVersion}>
                        <Trash2 data-icon="inline-start" />
                        Delete
                      </Button>
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
      <div className="border-t border-[#f4f4f6] bg-[#fafafa] px-4 py-2 text-[11px] text-[#71717a]">
        {catalogSource === "supabase"
          ? "Actions save to Supabase. Restore returns an archived card to draft; publish it to make it selectable again."
          : "Actions save locally. Restore returns an archived card to draft; publish it to make it selectable again."}
      </div>
    </section>
  )
}

function MarketRatesEmptyState({
  market,
  canEdit,
  onAdd,
}: {
  market: RateCardMarket
  canEdit: boolean
  onAdd: () => void
}) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex size-10 items-center justify-center rounded-lg border border-[#e4e4e7] bg-[#fafafa] text-[#71717a]">
        <Package className="size-5" aria-hidden="true" />
      </span>
      <div className="mt-3 text-sm font-extrabold text-[#18181b]">No {market} rates saved for this card</div>
      <div className="mt-1 max-w-md text-xs text-[#71717a]">
        This fiscal-year card has no {market} labor, equipment, or planning prices.
      </div>
      <Button className="mt-4" size="sm" onClick={onAdd} disabled={!canEdit}>
        <Plus data-icon="inline-start" />
        Add {market} rates
      </Button>
    </div>
  )
}

function LaborRatesEditor({
  version,
  market,
  currency,
  canEdit,
  onPatch,
}: {
  version: AdminPriceBookVersionRecord
  market: RateCardMarket
  currency: Currency
  canEdit: boolean
  onPatch: (updater: (version: AdminPriceBookVersionRecord) => AdminPriceBookVersionRecord) => void
}) {
  const groupedRoles = laborRateGroups.map((group) => ({
    ...group,
    roles: version.roleRates.filter((role) => group.matches(role)),
  }))
  const groupedRoleIds = new Set(groupedRoles.flatMap((group) => group.roles.map((role) => role.id)))
  const otherRoles = version.roleRates.filter((role) => !groupedRoleIds.has(role.id))

  function updateRole(roleId: string, patch: Partial<AdminPriceBookVersionRecord["roleRates"][number]>) {
    onPatch((current) => ({
      ...current,
      roleRates: current.roleRates.map((role) => role.id === roleId ? { ...role, ...patch } : role),
    }))
  }

  function addRole(groupId: LaborRateGroupId) {
    const group = laborRateGroups.find((item) => item.id === groupId) ?? laborRateGroups[1]
    onPatch((current) => ({
      ...current,
      roleRates: [
        ...current.roleRates,
        {
          id: makeAdminId("role"),
          title: group.defaultTitle,
          category: group.category,
          trRate: 0,
          osRate: 0,
          sortOrder: current.roleRates.length + 1,
        },
      ],
    }))
  }

  function removeRole(roleId: string) {
    onPatch((current) => ({ ...current, roleRates: current.roleRates.filter((role) => role.id !== roleId) }))
  }

  function patchPlanning(code: "pre" | "pm" | "inv" | "recon", rate: number) {
    onPatch((current) => ({
      ...current,
      rules: {
        ...current.rules,
        planningRates: normalizePlanningRates({
          ...current.rules.planningRates,
          [code]: rate,
        }),
      },
    }))
  }

  return (
    <div>
      <EditorHeader icon={<Tags />} title="Labor prices" subtitle={`${market} planning rates plus approved travel and on-site day rates.`} />
      <section className="border-b border-[#f4f4f6] bg-[#fcfcfd] px-4 py-2">
        <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-xs font-extrabold text-[#18181b]">Planning rates</div>
            <div className="mt-0.5 text-[11px] text-[#71717a]">Admin-controlled PM, PE, inventory, and reconciliation rates used by estimates.</div>
          </div>
        </div>
        <div className="grid max-w-[860px] gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
          <MoneyField align="right" label="Pre-event config" value={version.rules.planningRates.pre} currency={currency} disabled={!canEdit} onChange={(value) => patchPlanning("pre", value)} />
          <MoneyField align="right" label="Project mgmt" value={version.rules.planningRates.pm} currency={currency} disabled={!canEdit} onChange={(value) => patchPlanning("pm", value)} />
          <MoneyField align="right" label="Inventory" value={version.rules.planningRates.inv} currency={currency} disabled={!canEdit} onChange={(value) => patchPlanning("inv", value)} />
          <MoneyField align="right" label="Reconciliation" value={version.rules.planningRates.recon} currency={currency} disabled={!canEdit} onChange={(value) => patchPlanning("recon", value)} />
        </div>
      </section>
      <div className="divide-y divide-[#ececef]">
        {groupedRoles.map((group) => (
          <LaborRateGroupSection
            key={group.id}
            group={group}
            currency={currency}
            canEdit={canEdit}
            onAdd={() => addRole(group.id)}
            onRemove={removeRole}
            onUpdate={updateRole}
          />
        ))}
        {otherRoles.length ? (
          <LaborRateGroupSection
            group={{
              id: "other",
              label: "Other",
              description: "Unmatched roles from imported data.",
              category: "technical_support",
              defaultTitle: "New role",
              roles: otherRoles,
              matches: () => false,
            }}
            currency={currency}
            canEdit={canEdit}
            onAdd={() => addRole("technical-support")}
            onRemove={removeRole}
            onUpdate={updateRole}
          />
        ) : null}
      </div>
    </div>
  )
}

type LaborRate = AdminPriceBookVersionRecord["roleRates"][number]
type LaborRateGroupId = "project-management" | "technical-support" | "network" | "vip-support"
type LaborRateGroup = {
  id: LaborRateGroupId | "other"
  label: string
  description: string
  category: string
  defaultTitle: string
  roles?: LaborRate[]
  matches: (role: LaborRate) => boolean
}
type BaseLaborRateGroup = Omit<LaborRateGroup, "id" | "roles"> & { id: LaborRateGroupId }

const laborRateGroups: BaseLaborRateGroup[] = [
  {
    id: "project-management",
    label: "Project management",
    description: "PM and lead project coverage.",
    category: "project_management",
    defaultTitle: "Project Manager",
    matches: (role) => normalizedRoleText(role).includes("project manager") || normalizedRoleText(role).includes("project_management"),
  },
  {
    id: "technical-support",
    label: "Technical support",
    description: "General lead tech and tech positions.",
    category: "technical_support",
    defaultTitle: "Technician",
    matches: (role) => {
      const text = normalizedRoleText(role)
      return !text.includes("network") && !text.includes("vip support") && (text.includes("technician") || text.includes("tech") || text.includes("technical_support"))
    },
  },
  {
    id: "network",
    label: "Network",
    description: "Network lead and network technician roles.",
    category: "technical_support",
    defaultTitle: "Network Technician",
    matches: (role) => normalizedRoleText(role).includes("network"),
  },
  {
    id: "vip-support",
    label: "VIP Support",
    description: "VIP lead and technician roles.",
    category: "technical_support",
    defaultTitle: "VIP Support Technician",
    matches: (role) => normalizedRoleText(role).includes("vip support"),
  },
]

function LaborRateGroupSection({
  group,
  currency,
  canEdit,
  onAdd,
  onRemove,
  onUpdate,
}: {
  group: LaborRateGroup & { roles: LaborRate[] }
  currency: Currency
  canEdit: boolean
  onAdd: () => void
  onRemove: (roleId: string) => void
  onUpdate: (roleId: string, patch: Partial<LaborRate>) => void
}) {
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#fafafa] px-4 py-1.5">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <div className="text-xs font-extrabold text-[#18181b]">{group.label}</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-[#e4e4e7] bg-white px-2 py-0.5 text-[10px] font-bold text-[#71717a]">
            {group.roles.length} positions
          </span>
          <Button size="xs" variant="outline" onClick={onAdd} disabled={!canEdit}>
            <Plus data-icon="inline-start" />
            Position
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] max-w-[900px] table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            <col className="w-[48%]" />
            <col className="w-[21%]" />
            <col className="w-[21%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead>
            <tr className="bg-white text-[9px] uppercase tracking-[0.4px] text-[#71717a] [&>th]:py-1">
              <AdminTh>Position</AdminTh>
              <AdminTh align="right">TR rate</AdminTh>
              <AdminTh align="right">OS rate</AdminTh>
              <AdminTh align="right">Actions</AdminTh>
            </tr>
          </thead>
          <tbody>
            {group.roles.map((role) => (
              <tr key={role.id} className="[&>td]:py-1">
                <AdminTd>
                  <Input value={role.title} disabled={!canEdit} onChange={(event) => onUpdate(role.id, { title: event.target.value })} className="h-7 max-w-[420px] text-xs font-semibold" />
                </AdminTd>
                <AdminTd align="right">
                  <MoneyInput value={role.trRate} currency={currency} disabled={!canEdit} onChange={(trRate) => onUpdate(role.id, { trRate })} />
                </AdminTd>
                <AdminTd align="right">
                  <MoneyInput value={role.osRate} currency={currency} disabled={!canEdit} onChange={(osRate) => onUpdate(role.id, { osRate })} />
                </AdminTd>
                <AdminTd align="right">
                  <Button size="icon-xs" variant="ghost" disabled={!canEdit} onClick={() => onRemove(role.id)} aria-label={`Remove ${role.title}`}>
                    <Trash2 />
                  </Button>
                </AdminTd>
              </tr>
            ))}
            {!group.roles.length ? (
              <tr>
                <td colSpan={4} className="border-b border-[#f4f4f6] px-4 py-5 text-center text-xs text-[#a1a1aa]">
                  No positions in this group.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function normalizedRoleText(role: LaborRate) {
  return `${role.title} ${role.category}`.toLowerCase()
}

function EquipmentRatesEditor({
  version,
  market,
  currency,
  canEdit,
  customerName,
  onPatch,
}: {
  version: AdminPriceBookVersionRecord
  market: RateCardMarket
  currency: Currency
  canEdit: boolean
  customerName: string
  onPatch: (updater: (version: AdminPriceBookVersionRecord) => AdminPriceBookVersionRecord) => void
}) {
  function updateItem(itemId: string, patch: Partial<AdminPriceBookVersionRecord["equipmentRates"][number]>) {
    onPatch((current) => ({
      ...current,
      equipmentRates: current.equipmentRates.map((item) => item.id === itemId ? { ...item, ...patch } : item),
    }))
  }

  const customerEquipment = version.equipmentRates.filter((item) => item.assetOwner === "customer")
  const customerOwnedEnabled = version.rules.customerOwnedEquipmentEnabled
  const customerLabel = customerName.trim() || "Customer"
  const [ownerTab, setOwnerTab] = React.useState<EquipmentAssetOwner>("vendor")
  const visibleOwnerTab = customerOwnedEnabled ? ownerTab : "vendor"

  function addItem(assetOwner: EquipmentAssetOwner, category = "Other rentals") {
    onPatch((current) => ({
      ...current,
      equipmentRates: [
        ...current.equipmentRates,
        equipmentRateForNewCategory(
          makeAdminId("equipment"),
          category,
          assetOwner,
          nextEquipmentSortOrder(current.equipmentRates, category, assetOwner)
        ),
      ],
    }))
  }

  function addCategory(assetOwner: EquipmentAssetOwner) {
    const category = window.prompt("Category name")?.trim()
    if (!category) return
    const exists = version.equipmentRates.some((item) => (
      item.assetOwner === assetOwner && equipmentCategoryForRate(item).toLowerCase() === category.toLowerCase()
    ))
    if (exists) {
      window.alert(`${category} already exists in this equipment section.`)
      return
    }
    addItem(assetOwner, category)
  }

  function removeItem(itemId: string) {
    onPatch((current) => ({ ...current, equipmentRates: current.equipmentRates.filter((item) => item.id !== itemId) }))
  }

  function removeGroup(assetOwner: EquipmentAssetOwner, groupId: EquipmentGroupId) {
    onPatch((current) => ({
      ...current,
      equipmentRates: equipmentRatesWithoutGroup(current.equipmentRates, groupId, assetOwner),
    }))
  }

  function renameCategory(assetOwner: EquipmentAssetOwner, currentCategory: string, nextCategory: string) {
    onPatch((current) => ({
      ...current,
      equipmentRates: renameEquipmentCategory(current.equipmentRates, currentCategory, nextCategory, assetOwner),
    }))
  }

  function reassignItem(itemId: string, category: string) {
    onPatch((current) => ({
      ...current,
      equipmentRates: reassignEquipmentCategory(current.equipmentRates, itemId, category),
    }))
  }

  function moveItem(itemId: string, direction: "up" | "down") {
    onPatch((current) => ({
      ...current,
      equipmentRates: moveEquipmentRateWithinCategory(current.equipmentRates, itemId, direction),
    }))
  }

  function toggleCustomerOwnedEquipment() {
    const enabled = !customerOwnedEnabled
    if (!enabled && customerEquipment.length) {
      window.alert(`Delete all ${customerName.trim() || "customer"}-owned equipment categories before turning this off.`)
      return
    }
    onPatch((current) => ({
      ...current,
      rules: { ...current.rules, customerOwnedEquipmentEnabled: enabled },
    }))
    setOwnerTab(enabled ? "customer" : "vendor")
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#d4d4d8] bg-white p-1">
          <button
            type="button"
            onClick={() => setOwnerTab("vendor")}
            className={cn(
              "rounded-md px-3 py-1.5 text-[11px] font-bold transition",
              visibleOwnerTab === "vendor" ? "bg-[#18181b] text-white" : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#27272a]"
            )}
          >
            Rental Equipment
          </button>
          {customerOwnedEnabled ? (
            <button
              type="button"
              onClick={() => setOwnerTab("customer")}
              className={cn(
                "rounded-md px-3 py-1.5 text-[11px] font-bold transition",
                visibleOwnerTab === "customer" ? "bg-[#18181b] text-white" : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#27272a]"
              )}
            >
              {customerLabel} Rental Equipment
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-[0.35px] text-[#52525b]">Customer Owned Equipment</div>
            <div className="text-[10px] text-[#a1a1aa]">Available to estimates without affecting rental revenue.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={customerOwnedEnabled}
            aria-label="Customer Owned Equipment"
            disabled={!canEdit}
            onClick={toggleCustomerOwnedEquipment}
            className={cn(
              "relative h-6 w-11 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50",
              customerOwnedEnabled ? "border-[#18181b] bg-[#18181b]" : "border-[#d4d4d8] bg-[#e4e4e7]"
            )}
          >
            <span
              className={cn(
                "absolute left-0 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
                customerOwnedEnabled ? "translate-x-5" : "translate-x-0.5"
              )}
            />
          </button>
        </div>
      </div>
      {visibleOwnerTab === "vendor" ? (
        <EquipmentOwnerEditor
          title="Rental Equipment"
          subtitle={`${market} rental catalog.`}
          emptyMessage="No rental equipment in this rate card."
          assetOwner="vendor"
          items={version.equipmentRates.filter((item) => item.assetOwner === "vendor")}
          currency={currency}
          canEdit={canEdit}
          fiscalYear={fiscalYearLabel(version.versionNumber)}
          onAdd={addItem}
          onAddCategory={addCategory}
          onUpdate={updateItem}
          onReassign={reassignItem}
          onMove={moveItem}
          onRemove={removeItem}
          onRemoveGroup={removeGroup}
          onRenameCategory={renameCategory}
        />
      ) : customerOwnedEnabled ? (
        <EquipmentOwnerEditor
          title={`${customerLabel} Owned Equipment`}
          subtitle={`${market} ${customerLabel} assets available to PMs without affecting rental equipment revenue.`}
          emptyMessage={`No ${customerLabel}-owned equipment in this rate card. Add a category to begin.`}
          assetOwner="customer"
          items={customerEquipment}
          currency={currency}
          canEdit={canEdit}
          fiscalYear={fiscalYearLabel(version.versionNumber)}
          onAdd={addItem}
          onAddCategory={addCategory}
          onUpdate={updateItem}
          onReassign={reassignItem}
          onMove={moveItem}
          onRemove={removeItem}
          onRemoveGroup={removeGroup}
          onRenameCategory={renameCategory}
        />
      ) : null}
    </div>
  )
}

function EquipmentOwnerEditor({
  title,
  subtitle,
  emptyMessage,
  assetOwner,
  items,
  currency,
  canEdit,
  fiscalYear,
  onAdd,
  onAddCategory,
  onUpdate,
  onReassign,
  onMove,
  onRemove,
  onRemoveGroup,
  onRenameCategory,
}: {
  title: string
  subtitle: string
  emptyMessage: string
  assetOwner: EquipmentAssetOwner
  items: AdminPriceBookVersionRecord["equipmentRates"]
  currency: Currency
  canEdit: boolean
  fiscalYear: string
  onAdd: (assetOwner: EquipmentAssetOwner, category?: string) => void
  onAddCategory: (assetOwner: EquipmentAssetOwner) => void
  onUpdate: (itemId: string, patch: Partial<AdminPriceBookVersionRecord["equipmentRates"][number]>) => void
  onReassign: (itemId: string, category: string) => void
  onMove: (itemId: string, direction: "up" | "down") => void
  onRemove: (itemId: string) => void
  onRemoveGroup: (assetOwner: EquipmentAssetOwner, groupId: EquipmentGroupId) => void
  onRenameCategory: (assetOwner: EquipmentAssetOwner, currentCategory: string, nextCategory: string) => void
}) {
  const groupedEquipment = groupedEquipmentRates(items)
  const [renamingCategory, setRenamingCategory] = React.useState<string | null>(null)
  const [categoryDraft, setCategoryDraft] = React.useState("")

  function startCategoryRename(category: string) {
    setRenamingCategory(category)
    setCategoryDraft(category)
  }

  function finishCategoryRename() {
    if (renamingCategory && categoryDraft.trim()) {
      onRenameCategory(assetOwner, renamingCategory, categoryDraft)
    }
    setRenamingCategory(null)
    setCategoryDraft("")
  }

  function confirmGroupRemoval(group: (typeof groupedEquipment)[number]) {
    const itemLabel = group.items.length === 1 ? "item" : "items"
    const confirmed = window.confirm(
      `Delete ${group.label} (${group.items.length} ${itemLabel}) from ${fiscalYear}?`
    )
    if (confirmed) onRemoveGroup(assetOwner, group.id)
  }

  return (
    <section className="border-b border-[#e4e4e7] last:border-b-0">
      <EditorHeader icon={<Package />} title={title} subtitle={subtitle} actionLabel="Category" canEdit={canEdit} onAction={() => onAddCategory(assetOwner)} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px] border-separate border-spacing-0 text-xs">
          <thead>
            <tr className="bg-white text-[9px] uppercase tracking-[0.4px] text-[#71717a]">
              <AdminTh>{assetOwner === "customer" ? "Customer asset" : "Rental item"}</AdminTh>
              <AdminTh>Category</AdminTh>
              <AdminTh align="right">Unit price</AdminTh>
              <AdminTh align="right">Actions</AdminTh>
            </tr>
          </thead>
          <tbody>
            {groupedEquipment.map((group) => (
              <React.Fragment key={group.id}>
                <tr>
                  <td colSpan={4} className="border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {renamingCategory === group.id ? (
                          <Input
                            autoFocus
                            value={categoryDraft}
                            disabled={!canEdit}
                            aria-label={`Rename ${group.label} category`}
                            onChange={(event) => setCategoryDraft(event.target.value)}
                            onBlur={finishCategoryRename}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault()
                                finishCategoryRename()
                              }
                              if (event.key === "Escape") {
                                setRenamingCategory(null)
                                setCategoryDraft("")
                              }
                            }}
                            className="h-7 max-w-sm text-xs font-bold"
                          />
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <div className="truncate text-[10px] font-bold uppercase tracking-[0.5px] text-[#52525b]">{group.label}</div>
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              disabled={!canEdit}
                              onClick={() => startCategoryRename(group.id)}
                              aria-label={`Rename ${group.label} category`}
                            >
                              <Pencil />
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="rounded-full border border-[#e4e4e7] bg-white px-2 py-0.5 text-[10px] font-bold text-[#71717a]">
                          {group.items.length}
                        </div>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={!canEdit}
                          onClick={() => onAdd(assetOwner, group.id)}
                          aria-label={`Add item to ${group.label}`}
                        >
                          <Plus data-icon="inline-start" />
                          Item
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={!canEdit}
                          onClick={() => confirmGroupRemoval(group)}
                          aria-label={`Delete ${group.label} category`}
                          title={`Delete ${group.label}`}
                          className="text-[#dc2626] hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </td>
                </tr>
                {group.items.map((item) => (
                  <tr key={item.id}>
                    <AdminTd>
                      <Input value={item.name} disabled={!canEdit} onChange={(event) => onUpdate(item.id, { name: event.target.value })} className="h-8 text-xs font-semibold" />
                    </AdminTd>
                    <AdminTd>
                      <select
                        value={equipmentCategoryForRate(item)}
                        disabled={!canEdit}
                        onChange={(event) => onReassign(item.id, event.target.value)}
                        aria-label={`Category for ${item.name}`}
                        className="h-8 w-full min-w-40 rounded-md border border-[#e4e4e7] bg-white px-2 text-xs font-semibold text-[#27272a] outline-none focus:border-[#a5b4fc] focus:ring-2 focus:ring-[#e0e7ff] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {groupedEquipment.map((categoryGroup) => (
                          <option key={categoryGroup.id} value={categoryGroup.id}>{categoryGroup.label}</option>
                        ))}
                      </select>
                    </AdminTd>
                    <AdminTd align="right">
                      <MoneyInput value={item.unitPrice} currency={currency} disabled={!canEdit} onChange={(unitPrice) => onUpdate(item.id, { unitPrice })} />
                    </AdminTd>
                    <AdminTd align="right">
                      <div className="flex justify-end gap-0.5">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={!canEdit || group.items[0]?.id === item.id}
                          onClick={() => onMove(item.id, "up")}
                          aria-label={`Move ${item.name} up`}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          disabled={!canEdit || group.items[group.items.length - 1]?.id === item.id}
                          onClick={() => onMove(item.id, "down")}
                          aria-label={`Move ${item.name} down`}
                        >
                          <ArrowDown />
                        </Button>
                        <Button size="icon-xs" variant="ghost" disabled={!canEdit} onClick={() => onRemove(item.id)} aria-label={`Remove ${item.name}`}>
                          <Trash2 />
                        </Button>
                      </div>
                    </AdminTd>
                  </tr>
                ))}
              </React.Fragment>
            ))}
            {!items.length ? (
              <tr>
                <td colSpan={4} className="border-b border-[#f4f4f6] px-4 py-5 text-center text-xs text-[#a1a1aa]">
                  {emptyMessage}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function RulesEditor({
  version,
  market,
  currency,
  canEdit,
  customerName,
  onPatch,
}: {
  version: AdminPriceBookVersionRecord
  market: RateCardMarket
  currency: Currency
  canEdit: boolean
  customerName: string
  onPatch: (updater: (version: AdminPriceBookVersionRecord) => AdminPriceBookVersionRecord) => void
}) {
  function patchRules(patch: Partial<AdminPriceBookVersionRecord["rules"]>) {
    onPatch((current) => ({ ...current, rules: { ...current.rules, ...patch } }))
  }

  function patchVersion(patch: Partial<AdminPriceBookVersionRecord>) {
    onPatch((current) => ({ ...current, ...patch }))
  }

  return (
    <div>
      <EditorHeader icon={<CheckCircle2 />} title="Rate-card rules" subtitle={`${market} version defaults that are not position or rental prices.`} />
      <div className="grid gap-4 p-4 xl:grid-cols-[1fr_1fr]">
        <section className="rounded-[10px] border border-[#e4e4e7] bg-white p-3">
          <div className="mb-3 text-xs font-bold">Defaults</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Currency" value={currency} disabled onChange={() => undefined} />
            {market === "US" ? (
              <PercentField label="B&O rate on expenses" value={version.rules.expenseTaxRate} disabled={!canEdit} onChange={(expenseTaxRate) => patchRules({ expenseTaxRate })} />
            ) : null}
            <div className="rounded-lg border border-[#e4e4e7] px-3 py-2.5 sm:col-span-2">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.35px] text-[#52525b]">Customer Event Discount</div>
                  <div className="mt-0.5 text-[10px] text-[#a1a1aa]">
                    Default for {market} estimates on this rate card. Leave blank for no discount.
                  </div>
                </div>
                <PercentField
                  label={`${customerName.trim() || "Customer"} Event Discount % · ${market}`}
                  value={version.rules.eventDiscountRate}
                  disabled={!canEdit}
                  blankWhenZero
                  onChange={(eventDiscountRate) => patchRules({ eventDiscountRate })}
                />
              </div>
            </div>
          </div>
        </section>
        <section className="rounded-[10px] border border-[#e4e4e7] bg-white p-3">
          <div className="mb-3 text-xs font-bold">Version notes</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Effective date" value={version.effectiveDate ?? ""} disabled={!canEdit} onChange={(effectiveDate) => patchVersion({ effectiveDate })} />
            <AdminField className="sm:col-span-2" label="Notes" value={version.notes ?? ""} disabled={!canEdit} onChange={(notes) => patchVersion({ notes })} />
          </div>
        </section>
      </div>
    </div>
  )
}

function EditorHeader({
  icon,
  title,
  subtitle,
  actionLabel,
  canEdit,
  onAction,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  actionLabel?: string
  canEdit?: boolean
  onAction?: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f4f4f6] px-4 py-2.5">
      <div className="flex items-center gap-2">
        <div className="flex size-7 items-center justify-center rounded-lg bg-[#f4f4f5] text-[#52525b] [&_svg]:size-3.5">{icon}</div>
        <div>
          <div className="text-xs font-extrabold text-[#18181b]">{title}</div>
          <div className="mt-0.5 text-[11px] text-[#71717a]">{subtitle}</div>
        </div>
      </div>
      {actionLabel && onAction ? (
        <Button size="xs" variant="outline" onClick={onAction} disabled={!canEdit}>
          <Plus data-icon="inline-start" />
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}

function AdminField({
  label,
  value,
  disabled,
  className,
  onChange,
}: {
  label: string
  value: string
  disabled: boolean
  className?: string
  onChange: (value: string) => void
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-[0.5px] text-[#71717a]">{label}</span>
      <Input value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="h-8 text-xs" />
    </label>
  )
}

function AdminTextArea({
  label,
  value,
  disabled,
  className,
  onChange,
}: {
  label: string
  value: string
  disabled: boolean
  className?: string
  onChange: (value: string) => void
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-[0.5px] text-[#71717a]">{label}</span>
      <textarea
        value={value}
        disabled={disabled}
        rows={4}
        onChange={(event) => onChange(event.target.value)}
        className="flex min-h-20 w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
      />
    </label>
  )
}

function MoneyField({
  label,
  value,
  currency,
  disabled,
  align = "left",
  onChange,
}: {
  label: string
  value: number
  currency: Currency
  disabled: boolean
  align?: "left" | "right"
  onChange: (value: number) => void
}) {
  return (
    <label className="block">
      <span className={cn(
        "mb-1 block text-[9px] font-bold uppercase tracking-[0.5px] text-[#71717a]",
        align === "right" ? "text-right" : "text-left"
      )}>
        {label}
      </span>
      <MoneyInput value={value} currency={currency} disabled={disabled} onChange={onChange} />
    </label>
  )
}

function PercentField({
  label,
  value,
  disabled,
  blankWhenZero = false,
  onChange,
}: {
  label: string
  value: number
  disabled: boolean
  blankWhenZero?: boolean
  onChange: (value: number) => void
}) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-[0.5px] text-[#71717a]">{label}</span>
      <div className="relative">
        <Input
          value={blankWhenZero && value === 0 ? "" : formatPercentInput(value)}
          placeholder={blankWhenZero ? "None" : undefined}
          disabled={disabled}
          onChange={(event) => onChange(parsePercentInput(event.target.value))}
          className="h-8 pr-8 text-right text-xs font-bold tabular-nums"
        />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#a1a1aa]">%</span>
      </div>
    </label>
  )
}

function MoneyInput({
  value,
  currency,
  disabled,
  onChange,
}: {
  value: number
  currency: Currency
  disabled: boolean
  onChange: (value: number) => void
}) {
  return (
    <div className="relative ml-auto w-[112px]">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#a1a1aa]">{currencySymbol(currency)}</span>
      <Input
        value={String(value)}
        disabled={disabled}
        onChange={(event) => onChange(parseMoney(event.target.value))}
        className="h-7 pl-6 text-right text-xs font-bold tabular-nums"
      />
    </div>
  )
}

function AdminTh({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th className={cn("border-b border-[#e4e4e7] px-3 py-1.5 font-semibold", align === "right" ? "text-right" : "text-left")}>
      {children}
    </th>
  )
}

function AdminTd({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <td className={cn("border-b border-[#f4f4f6] px-3 py-1.5 align-middle", align === "right" ? "text-right" : "text-left")}>
      {children}
    </td>
  )
}

function StatusPill({ status }: { status: PriceBookStatus }) {
  return (
    <span className={cn(
      "rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase",
      status === "active"
        ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
        : status === "draft"
          ? "border-[#fde68a] bg-[#fef9c3] text-[#a16207]"
          : "border-[#e4e4e7] bg-[#fafafa] text-[#71717a]"
    )}>
      {status}
    </span>
  )
}

function buildLocalAdminCatalog(
  customers: Array<{ id: string; name: string }>,
  priceBooks: PriceBook[],
  roleLibrary: Role[]
): AdminCustomerRecord[] {
  return customers.map((customer) => {
    const customerPriceBooks = priceBooks.filter((priceBook) => priceBook.customerId === customer.id)
    const isDefaultCustomer = customer.id === DEFAULT_CUSTOMER_ID
    const priceBookId = isDefaultCustomer ? DEFAULT_CUSTOMER_RATE_CARD_ID : `${customer.id}-rate-card-us`
    return {
      id: customer.id,
      name: customer.name,
      billingContact: isDefaultCustomer ? "" : "Sam Patel",
      billingEmail: "",
      billingAddress: "",
      invoiceBillTo: "",
      defaultLocation: "US",
      notes: isDefaultCustomer
        ? "Generic starting customer copied from Acme Events pricing for new-client estimates."
        : "Acme Events customer pricing preview.",
      priceBooks: [
        {
          id: priceBookId,
          customerId: customer.id,
          name: isDefaultCustomer ? "Default Event Rate Card US" : `${customer.name} Event Rate Card US`,
          versions: customerPriceBooks.map((priceBook, index) => withVersionCatalogDefaults({
            id: priceBook.id,
            priceBookId,
            versionNumber: extractVersionNumber(priceBook.label) ?? 27 + index,
            status: priceBook.status,
            effectiveDate: priceBook.status === "active" ? "2026-07-01" : null,
            notes: priceBook.status === "active" ? "Active customer pricing used by PM estimates." : "Draft customer pricing.",
            rules: {
              currency: priceBook.currency,
              planningRates: normalizePlanningRates(priceBook.planningRates),
              suppliesRate: 0,
              expenseTaxRate: 0.015,
              eventDiscountRate: priceBook.eventDiscountRate,
              customerOwnedEquipmentEnabled: priceBook.customerOwnedEquipmentEnabled,
            },
            roleRates: roleLibrary.map((role, roleIndex) => ({
              id: `${priceBook.id}-${role.id}`,
              title: role.name,
              category: role.category,
              trRate: roleRateForCode(role, "TR"),
              osRate: roleRateForCode(role, "OS"),
              sortOrder: roleIndex + 1,
            })),
            equipmentRates: DEFAULT_EQUIPMENT_RATES.map((item) => ({
              id: `${priceBook.id}-${item.id}`,
              name: item.name,
              category: item.category,
              unitPrice: item.unitPrice,
              sortOrder: item.sortOrder,
              assetOwner: item.assetOwner,
            })),
            expensePolicies: [
              { id: `${priceBook.id}-transport`, name: "Transportation", basis: "perPerson", rate: DEFAULT_EXPENSE_RATES.transport, sortOrder: 1 },
              { id: `${priceBook.id}-meals`, name: "Meals", basis: "perDay", rate: DEFAULT_EXPENSE_RATES.meals, sortOrder: 2 },
              { id: `${priceBook.id}-lodging`, name: "Lodging", basis: "perNight", rate: DEFAULT_EXPENSE_RATES.lodging, sortOrder: 3 },
              { id: `${priceBook.id}-misc`, name: "Miscellaneous", basis: "perPerson", rate: DEFAULT_EXPENSE_RATES.misc, sortOrder: 4 },
            ],
            taxPolicy: defaultTaxPolicy(`${priceBook.id}-tax`),
            estimateReferenceCount: 0,
          })),
        },
      ],
    }
  })
}

function catalogStats(catalog: AdminCustomerRecord[]) {
  return catalog.reduce(
    (stats, customer) => {
      stats.customers += 1
      stats.priceBooks += customer.priceBooks.length
      for (const priceBook of customer.priceBooks) {
        for (const version of priceBook.versions) {
          if (version.status === "active") stats.active += 1
          if (version.status === "draft") stats.drafts += 1
          if (version.status === "archived") stats.archived += 1
        }
      }
      return stats
    },
    { customers: 0, priceBooks: 0, active: 0, drafts: 0, archived: 0 }
  )
}

function firstActiveVersion(customer: AdminCustomerRecord) {
  for (const priceBook of customer.priceBooks) {
    const active = priceBook.versions.find((version) => version.status === "active")
    if (active) return active
  }
  return null
}

function marketCurrency(market: RateCardMarket): Currency {
  return rateCardMarkets.find((item) => item.value === market)?.currency ?? "USD"
}

function marketVersionFor(version: AdminPriceBookVersionRecord, market: RateCardMarket): AdminPriceBookVersionRecord | null {
  if (market === "US") {
    return {
      ...version,
      rules: {
        ...version.rules,
        currency: marketCurrency(market),
        planningRates: normalizePlanningRates(version.rules.planningRates),
      },
    }
  }

  const pricing = version.marketPricing?.[market]
  if (!pricing) return null
  return {
    ...version,
    rules: { ...pricing.rules, expenseTaxRate: 0 },
    roleRates: pricing.roleRates,
    equipmentRates: pricing.equipmentRates,
  }
}

function updateVersionMarket(
  version: AdminPriceBookVersionRecord,
  market: RateCardMarket,
  updater: (version: AdminPriceBookVersionRecord) => AdminPriceBookVersionRecord
): AdminPriceBookVersionRecord {
  if (market === "US") {
    const marketVersion = marketVersionFor(version, market)
    if (!marketVersion) return version
    const updated = updater(marketVersion)
    return withVersionCatalogDefaults({
      ...version,
      ...updated,
      marketPricing: version.marketPricing,
    })
  }

  const marketVersion = marketVersionFor(version, market)
  if (!marketVersion) return version
  const updatedMarketVersion = updater(marketVersion)
  const pricing: AdminMarketPricingRecord = {
    rules: {
      ...updatedMarketVersion.rules,
      currency: marketCurrency(market),
      planningRates: normalizePlanningRates(updatedMarketVersion.rules.planningRates),
    },
    roleRates: updatedMarketVersion.roleRates,
    equipmentRates: updatedMarketVersion.equipmentRates,
  }

  return withVersionCatalogDefaults({
    ...version,
    marketPricing: {
      ...version.marketPricing,
      [market]: pricing,
    },
  })
}

function emptyVersion(id: string, priceBookId: string): AdminPriceBookVersionRecord {
  return withVersionCatalogDefaults({
    id,
    priceBookId,
    versionNumber: 1,
    status: "draft",
    effectiveDate: null,
    notes: "",
    rules: {
      currency: "USD",
      planningRates: { pre: 0, pm: 0, inv: 0, recon: 0 },
      suppliesRate: 0,
      expenseTaxRate: 0.015,
      eventDiscountRate: 0,
      customerOwnedEquipmentEnabled: false,
    },
    roleRates: [],
    equipmentRates: [],
    expensePolicies: [],
    taxPolicy: defaultTaxPolicy(),
    estimateReferenceCount: 0,
  })
}

function cloneVersion(
  version: AdminPriceBookVersionRecord,
  patch: Pick<AdminPriceBookVersionRecord, "id" | "priceBookId" | "status" | "versionNumber"> & Partial<AdminPriceBookVersionRecord>
): AdminPriceBookVersionRecord {
  return {
    ...version,
    ...patch,
    roleRates: version.roleRates.map((role) => ({ ...role, id: makeAdminId("role") })),
    equipmentRates: version.equipmentRates.map((item) => ({ ...item, id: makeAdminId("equipment") })),
    expensePolicies: version.expensePolicies.map((policy) => ({ ...policy, id: makeAdminId("expense") })),
    taxPolicy: version.taxPolicy ? { ...version.taxPolicy, id: makeAdminId("tax") } : defaultTaxPolicy(),
    marketPricing: cloneMarketPricing(version.marketPricing),
    estimateReferenceCount: patch.estimateReferenceCount ?? 0,
  }
}

function ensureDefaultCustomer(catalog: AdminCustomerRecord[]): AdminCustomerRecord[] {
  if (catalog.some((customer) => customer.id === DEFAULT_CUSTOMER_ID || customer.name.trim().toLowerCase() === "default customer")) {
    return catalog
  }

  const sourceCustomer =
    catalog.find((customer) => customer.id === DEMO_CLIENT_CUSTOMER_ID || customer.name.toLowerCase() === "acme events")
    ?? catalog[0]

  if (!sourceCustomer) return catalog

  return [cloneCustomerAsDefault(sourceCustomer), ...catalog]
}

function cloneCustomerAsDefault(sourceCustomer: AdminCustomerRecord): AdminCustomerRecord {
  const sourcePriceBooks = sourceCustomer.priceBooks.length ? sourceCustomer.priceBooks : [
    {
      id: DEFAULT_CUSTOMER_RATE_CARD_ID,
      customerId: DEFAULT_CUSTOMER_ID,
      name: "Default Event Rate Card US",
      versions: [emptyVersion("default-fy27-us-active", DEFAULT_CUSTOMER_RATE_CARD_ID)],
    },
  ]

  return {
    id: DEFAULT_CUSTOMER_ID,
    name: "Default customer",
    billingContact: "",
    billingEmail: "",
    billingAddress: "",
    invoiceBillTo: "",
    defaultLocation: sourceCustomer.defaultLocation ?? "US",
    notes: "Generic starting customer copied from Acme Events pricing for new-client estimates.",
    priceBooks: sourcePriceBooks.map(clonePriceBookAsDefault),
  }
}

function clonePriceBookAsDefault(priceBook: AdminPriceBookRecord, index: number): AdminPriceBookRecord {
  const priceBookId = index === 0 ? DEFAULT_CUSTOMER_RATE_CARD_ID : `${DEFAULT_CUSTOMER_RATE_CARD_ID}-${index + 1}`
  return {
    id: priceBookId,
    customerId: DEFAULT_CUSTOMER_ID,
    name: index === 0 ? "Default Event Rate Card US" : `Default Event Rate Card US ${index + 1}`,
    versions: priceBook.versions.map((version) => cloneVersionAsDefault(version, priceBookId)),
  }
}

function cloneVersionAsDefault(version: AdminPriceBookVersionRecord, priceBookId: string): AdminPriceBookVersionRecord {
  const versionId =
    priceBookId === DEFAULT_CUSTOMER_RATE_CARD_ID
      ? `default-fy${version.versionNumber}-${version.status === "active" ? "us-active" : version.status}`
      : `${priceBookId}-fy${version.versionNumber}-${version.status}`

  return {
    ...version,
    id: versionId,
    priceBookId,
    notes: version.status === "active" ? "Active default pricing copied from Acme Events." : "Draft default pricing copied from Acme Events.",
    rules: {
      ...version.rules,
      planningRates: normalizePlanningRates(version.rules.planningRates),
      eventDiscountRate: 0,
    },
    roleRates: version.roleRates.map((role, index) => ({
      ...role,
      id: stableCatalogChildId(versionId, "role", role.title, index),
    })),
    equipmentRates: version.equipmentRates.map((item, index) => ({
      ...item,
      id: stableCatalogChildId(versionId, "equipment", item.name, index),
    })),
    expensePolicies: version.expensePolicies.map((policy, index) => ({
      ...policy,
      id: stableCatalogChildId(versionId, "expense", policy.name, index),
    })),
    taxPolicy: version.taxPolicy
      ? { ...version.taxPolicy, id: stableCatalogChildId(versionId, "tax", version.taxPolicy.locationLabel ?? "default", 0) }
      : defaultTaxPolicy(stableCatalogChildId(versionId, "tax", "default", 0)),
    marketPricing: cloneMarketPricing(version.marketPricing, true),
    estimateReferenceCount: 0,
  }
}

function cloneMarketPricing(
  marketPricing: AdminPriceBookVersionRecord["marketPricing"],
  resetEventDiscount = false
): AdminPriceBookVersionRecord["marketPricing"] {
  if (!marketPricing) return undefined

  const cloned: Partial<Record<RateCardMarket, AdminMarketPricingRecord>> = {}

  for (const marketConfig of rateCardMarkets) {
    const pricing = marketPricing[marketConfig.value]
    if (!pricing) continue

    cloned[marketConfig.value] = {
      rules: {
        ...pricing.rules,
        planningRates: { ...pricing.rules.planningRates },
        eventDiscountRate: resetEventDiscount ? 0 : pricing.rules.eventDiscountRate,
      },
      roleRates: pricing.roleRates.map((role) => ({ ...role, id: makeAdminId("role") })),
      equipmentRates: pricing.equipmentRates.map((item) => ({ ...item, id: makeAdminId("equipment") })),
    }
  }

  return cloned
}

function stableCatalogChildId(versionId: string, prefix: string, value: string, index: number) {
  const key = equipmentNameKey(value) || String(index + 1)
  return `${versionId}-${prefix}-${key}`
}

function defaultTaxPolicy(id = makeAdminId("tax")) {
  return {
    id,
    locationLabel: "US default",
    boRate: 0.015,
    boLabor: false,
    boLogistics: true,
    boEquipment: false,
    boShipping: false,
    equipmentTaxRate: 0,
  }
}

function parseMoney(value: string) {
  const parsed = Number.parseFloat(value.replace(/[^0-9.]/g, ""))
  return Number.isFinite(parsed) ? parsed : 0
}

function parsePercentInput(value: string) {
  const parsed = Number.parseFloat(value.replace(/[^0-9.]/g, ""))
  return Number.isFinite(parsed) ? Math.max(0, parsed) / 100 : 0
}

function formatPercentInput(value: number) {
  const percent = value * 100
  return Number.isInteger(percent) ? String(percent) : percent.toFixed(2)
}

function extractVersionNumber(label: string) {
  const match = label.match(/FY(\d{2})/)
  if (!match) return null
  return Number.parseInt(match[1], 10)
}

function currencySymbol(currency: Currency) {
  return currency === "GBP" ? "£" : "$"
}

function makeAdminId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function readLocalCatalog() {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(ADMIN_CATALOG_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? withLocalCatalogDefaults(parsed as AdminCustomerRecord[]) : null
  } catch {
    return null
  }
}

function writeLocalCatalog(catalog: AdminCustomerRecord[]) {
  if (typeof window === "undefined") return
  window.localStorage.setItem(ADMIN_CATALOG_STORAGE_KEY, JSON.stringify(catalog))
}

function withVersionCatalogDefaults(version: AdminPriceBookVersionRecord): AdminPriceBookVersionRecord {
  const equipmentRates = version.equipmentRates.map((item) => ({
    ...item,
    category: equipmentCategoryForRate(item),
    assetOwner: item.assetOwner === "customer" || (item.assetOwner as string) === "acme-events" ? "customer" as const : "vendor" as const,
  }))
  return {
    ...version,
    estimateReferenceCount: version.estimateReferenceCount ?? 0,
    rules: {
      ...version.rules,
      currency: "USD",
      planningRates: normalizePlanningRates(version.rules.planningRates),
      eventDiscountRate: version.rules.eventDiscountRate ?? 0,
      customerOwnedEquipmentEnabled: version.rules.customerOwnedEquipmentEnabled === true
        || equipmentRates.some((item) => item.assetOwner === "customer"),
    },
    equipmentRates,
  }
}

function addMarketPricingFromBase(
  version: AdminPriceBookVersionRecord,
  market: Exclude<RateCardMarket, "US">
): AdminPriceBookVersionRecord {
  if (version.marketPricing?.[market]) return version
  const idPrefix = `${version.id}-${market.toLowerCase()}`
  const pricing: AdminMarketPricingRecord = {
    rules: {
      currency: marketCurrency(market),
      planningRates: normalizePlanningRates({ ...version.rules.planningRates }),
      suppliesRate: version.rules.suppliesRate,
      expenseTaxRate: 0,
      eventDiscountRate: version.rules.eventDiscountRate,
      customerOwnedEquipmentEnabled: version.rules.customerOwnedEquipmentEnabled,
    },
    roleRates: version.roleRates.map((role, index) => ({
      ...role,
      id: stableCatalogChildId(idPrefix, "role", role.title, index),
    })),
    equipmentRates: version.equipmentRates.map((item, index) => ({
      ...item,
      id: stableCatalogChildId(idPrefix, "equipment", item.name, index),
    })),
  }

  return withVersionCatalogDefaults({
    ...version,
    marketPricing: {
      ...version.marketPricing,
      [market]: pricing,
    },
  })
}

function withLocalCatalogDefaults(catalog: AdminCustomerRecord[]): AdminCustomerRecord[] {
  return ensureDefaultCustomer(catalog).map((customer) => ({
    ...customer,
    invoiceBillTo: typeof customer.invoiceBillTo === "string" ? customer.invoiceBillTo : null,
    priceBooks: customer.priceBooks.map((priceBook) => ({
      ...priceBook,
      versions: priceBook.versions.map(withVersionCatalogDefaults),
    })),
  }))
}

function equipmentNameKey(name: string) {
  return name.toLowerCase().replace("pritner", "printer").replace(/[^a-z0-9]+/g, "")
}

function normalizePlanningRates<T extends { inv: number; recon: number }>(planningRates: T): T {
  return {
    ...planningRates,
    recon: Number.isFinite(planningRates.recon) ? planningRates.recon : planningRates.inv,
  }
}

function formatSavedAt(date: Date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}
