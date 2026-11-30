import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/lib/supabase/types"

type Supabase = SupabaseClient<Database>
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function normalizeInvoiceBillTo(value: unknown) {
  if (typeof value !== "string") return null
  const normalized = value.trim()
  return normalized || null
}

/**
 * Bill-to belongs to the customer profile, not a rate-card version. Querying the
 * customer directly keeps invoice exports available for estimates on archived cards.
 */
export async function loadCustomerInvoiceBillTo(client: Supabase, customerId: string) {
  if (!UUID_PATTERN.test(customerId)) return null

  const { data, error } = await client
    .from("customers")
    .select("invoice_bill_to")
    .eq("id", customerId)
    .maybeSingle()

  if (error) throw error
  return normalizeInvoiceBillTo(data?.invoice_bill_to)
}
