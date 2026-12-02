// Built-in sample data for the public demo. Every name, price and number comes from DEMO_DATA.md
// (or is an obviously fake value consistent with it). This module is pure: it only describes
// drafts. The workspace turns the specs into records with makeEstimateRecord/makeEstimateVersion,
// and every dollar figure is computed by buildEstimateTotals in estimate-totals.ts.
import type { EstimateStatus, WorkspaceDraft } from "@/components/workspace/workspace-foundation"
import { DEFAULT_MISCELLANEOUS_AMOUNTS, type Area, type PriceBook, type WorkCode } from "@/lib/estimate-totals"

type CodeMap = Record<string, Record<string, WorkCode>>

export const seedAreas: Area[] = [
  {
    id: "keynote",
    name: "Keynote",
    code: "KEY",
    open: true,
    positions: [
      { id: "vip-support-lead", name: "VIP Support Lead", category: "Onsite Day Rates", rate: 1000 },
      { id: "vip-support-technician", name: "VIP Support Technician", category: "Onsite Day Rates", rate: 900 },
      { id: "lead-technician", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
    ],
    planning: { pre: 2, pm: 3, inv: 1, recon: 0 },
    equipment: [{ id: "eq-keynote-sdwan", name: "SD-WAN Appliance Pair", detail: "4 kits @ $2,800", value: 11200 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
  {
    id: "breakouts",
    name: "Breakouts",
    code: "BO",
    open: true,
    positions: [
      { id: "lead-technician-breakouts", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
      { id: "technician-breakouts-a", name: "Technician", category: "Onsite Day Rates", rate: 800 },
      { id: "technician-breakouts-b", name: "Technician", category: "Onsite Day Rates", rate: 800 },
    ],
    planning: { pre: 1, pm: 2, inv: 0, recon: 0 },
    equipment: [{ id: "eq-breakouts-ap", name: "Wi-Fi Access Point", detail: "12 @ $400", value: 4800 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
  {
    id: "registration",
    name: "Registration",
    code: "REG",
    open: true,
    positions: [
      { id: "lead-technician-registration", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
      { id: "technician-registration", name: "Technician", category: "Onsite Day Rates", rate: 800 },
    ],
    planning: { pre: 0, pm: 1, inv: 1, recon: 0 },
    equipment: [{ id: "eq-registration-printer", name: "Color Printer (11x17)", detail: "1 @ $650", value: 650 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
  {
    id: "expo",
    name: "Expo",
    code: "EXPO",
    open: true,
    positions: [
      { id: "network-lead", name: "Network Lead", category: "Onsite Day Rates", rate: 1000 },
      { id: "network-technician", name: "Network Technician", category: "Onsite Day Rates", rate: 900 },
      { id: "technician-expo", name: "Technician", category: "Onsite Day Rates", rate: 800 },
    ],
    planning: { pre: 2, pm: 2, inv: 1, recon: 0 },
    equipment: [{ id: "eq-expo-encoder", name: "Streaming Encoder Kit", detail: "1 @ $6,500", value: 6500 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
]

export const seedCodes: Record<string, Record<string, WorkCode>> = {
  keynote: {
    "0_2": "TR",
    "0_3": "OS",
    "0_4": "OS",
    "0_5": "TR",
    "1_2": "TR",
    "1_3": "OS",
    "1_4": "OS",
    "1_5": "TR",
    "2_2": "TR",
    "2_3": "OS",
    "2_4": "OS",
  },
  breakouts: {
    "0_6": "TR",
    "0_7": "OS",
    "0_8": "OS",
    "0_9": "TR",
    "1_7": "OS",
    "1_8": "OS",
    "2_6": "TR",
    "2_7": "OS",
    "2_8": "OS",
    "2_9": "TR",
  },
  registration: {
    "0_5": "OS",
    "0_6": "OS",
    "0_7": "OS",
    "1_5": "OS",
    "1_6": "OS",
  },
  expo: {
    "0_3": "TR",
    "0_4": "OS",
    "0_5": "OS",
    "0_6": "OS",
    "0_7": "OS",
    "0_8": "TR",
    "1_4": "OS",
    "1_5": "OS",
    "1_6": "OS",
    "2_5": "OS",
    "2_6": "OS",
  },
}

export type DemoSampleSpec = {
  id: string
  projectRecordId: string
  optionName: string
  projectStatus: "active" | "archived"
  owner: string
  createdAt: string
  updatedAt: string
  draft: WorkspaceDraft
  /** Saved revisions, oldest first. */
  revisions: Array<{ createdAt: string; draft: WorkspaceDraft }>
}

export type DemoSampleInput = {
  /** A blank draft (blankWorkspaceDraft); every sample draft is layered on top of it. */
  baseDraft: WorkspaceDraft
  /** The frozen US rate card the customer would be priced on. */
  priceBookFor: (customerId: string) => PriceBook
  /** Local calendar date (YYYY-MM-DD). Sample dates are relative to it so nothing auto-locks. */
  today: string
  now?: Date
}

export const DEMO_CUSTOMER_IDS = {
  acme: "acme-events",
  globex: "globex-corporation",
  initech: "initech-conferences",
} as const

function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

function hoursAgo(now: Date, hours: number) {
  return new Date(now.getTime() - hours * 3_600_000).toISOString()
}

function cloneArea(area: Area): Area {
  return JSON.parse(JSON.stringify(area)) as Area
}

function pickAreas(ids: string[]): Area[] {
  return ids.map((id) => {
    const area = seedAreas.find((candidate) => candidate.id === id)
    if (!area) throw new Error(`Unknown sample area ${id}`)
    return cloneArea(area)
  })
}

function cloneCodeMap(codes: CodeMap, areas: Area[], dayCount: number): CodeMap {
  const result: CodeMap = {}
  for (const area of areas) {
    const source = codes[area.id] ?? {}
    result[area.id] = Object.fromEntries(
      Object.entries(source).filter(([key]) => {
        const [row, day] = key.split("_").map(Number)
        return row < area.positions.length && day < dayCount
      })
    )
  }
  return result
}

type LayoutFields = Partial<WorkspaceDraft> & { customerId: string; areas: Area[]; codes: CodeMap; dayCount: number; startDate: string }

function layoutDraft(input: DemoSampleInput, fields: LayoutFields): WorkspaceDraft {
  const { dayCount, ...rest } = fields
  const priceBook = input.priceBookFor(fields.customerId)
  return {
    ...input.baseDraft,
    ...rest,
    endDate: addDays(fields.startDate, dayCount - 1),
    market: "US",
    priceBookId: priceBook.id,
    priceBookSnapshot: priceBook,
    codes: cloneCodeMap(fields.codes, fields.areas, dayCount),
    taxRatesArea: Object.fromEntries(fields.areas.map((area) => [area.id, { labor: 0, equipment: 0, shipping: 0 }])),
  }
}

/**
 * Three sample projects: Acme Spring Summit (one option, two saved revisions), Globex Partner Expo
 * (two options) and Initech Dev Days (in review, locked, one revision). The first spec is the one
 * the workspace opens.
 */
export function buildDemoSampleSpecs(input: DemoSampleInput): DemoSampleSpec[] {
  const now = input.now ?? new Date()
  const { today } = input
  const common = { quotedBy: "Jordan Lee", ukQuoteNumber: "", expenseMode: "all" as const, status: "draft" as EstimateStatus, snapshotLocked: false }

  // --- Acme Spring Summit -------------------------------------------------------------
  const acmeAreas = pickAreas(["keynote", "breakouts", "registration", "expo"])
  // Obviously fake logistics amounts so the Shipping / ISP / Supplies tab has content.
  acmeAreas[0].miscellaneous = { ...DEFAULT_MISCELLANEOUS_AMOUNTS, shipping: 1200, supplies: 450 }
  acmeAreas[3].ispCircuits = [{ id: "isp-expo-primary", supplier: "Example Carrier", amount: 2400 }]
  acmeAreas[3].miscellaneous = { ...DEFAULT_MISCELLANEOUS_AMOUNTS, shipping: 900 }
  const acmeFields = {
    ...common,
    customerId: DEMO_CUSTOMER_IDS.acme,
    projectName: "Acme Spring Summit",
    projectId: "26-AE-0001",
    estimateProvidedFor: "Sam Patel",
    projectLocation: "Lakeside Convention Center",
    estimateNote: "Sample estimate. All names and prices are made up.",
    quoteCreated: addDays(today, -12),
    clientVendorId: "1234567",
    clientPoNumber: "TBD",
    startDate: addDays(today, 35),
    dayCount: 12,
  }
  const acmeDraft = layoutDraft(input, { ...acmeFields, areas: acmeAreas, codes: seedCodes })
  const acmeFirstDraft = layoutDraft(input, {
    ...acmeFields,
    areas: acmeAreas.slice(0, 3).map(cloneArea),
    codes: seedCodes,
  })

  // --- Globex Partner Expo (two options) ---------------------------------------------
  const globexCodes: CodeMap = {
    registration: {
      "0_0": "TR", "0_1": "OS", "0_2": "OS", "0_3": "OS", "0_4": "TR",
      "1_1": "OS", "1_2": "OS", "1_3": "OS",
    },
    expo: {
      "0_0": "TR", "0_1": "OS", "0_2": "OS", "0_3": "OS", "0_4": "TR",
      "1_1": "OS", "1_2": "OS", "1_3": "OS",
      "2_1": "OS", "2_2": "OS",
    },
    breakouts: {
      "0_1": "OS", "0_2": "OS", "0_3": "OS",
      "1_1": "OS", "1_2": "OS", "1_3": "OS",
      "2_2": "OS", "2_3": "OS",
    },
  }
  const globexFields = {
    ...common,
    customerId: DEMO_CUSTOMER_IDS.globex,
    projectName: "Globex Partner Expo",
    projectId: "26-GC-0002",
    estimateProvidedFor: "Alex Rivera",
    projectLocation: "Harbor Expo Hall",
    estimateNote: "",
    quoteCreated: addDays(today, -6),
    clientVendorId: "",
    clientPoNumber: "",
    startDate: addDays(today, 70),
    dayCount: 5,
  }
  const globexA = layoutDraft(input, { ...globexFields, areas: pickAreas(["registration", "expo"]), codes: globexCodes })
  const globexBAreas = pickAreas(["registration", "expo", "breakouts"])
  globexBAreas[1].equipment = [
    { id: "eq-expo-encoder-b", name: "Streaming Encoder Kit", detail: "2 @ $6,500", value: 13000 },
  ]
  const globexB = layoutDraft(input, { ...globexFields, areas: globexBAreas, codes: globexCodes })

  // --- Initech Dev Days (in review) ---------------------------------------------------
  const initechCodes: CodeMap = {
    keynote: { "0_0": "TR", "0_1": "OS", "0_2": "OS", "0_3": "TR", "1_1": "OS", "1_2": "OS" },
    breakouts: { "0_1": "OS", "0_2": "OS", "1_1": "OS", "1_2": "OS", "2_1": "OS", "2_2": "OS" },
  }
  const initechDraft = layoutDraft(input, {
    ...common,
    status: "review",
    snapshotLocked: true,
    customerId: DEMO_CUSTOMER_IDS.initech,
    projectName: "Initech Dev Days",
    projectId: "26-IC-0003",
    estimateProvidedFor: "Jordan Lee",
    projectLocation: "Riverside Pavilion",
    estimateNote: "",
    quoteCreated: addDays(today, -14),
    clientVendorId: "",
    clientPoNumber: "",
    startDate: addDays(today, 100),
    dayCount: 4,
    areas: pickAreas(["keynote", "breakouts"]),
    codes: initechCodes,
  })

  return [
    {
      id: "estimate-demo-acme-a",
      projectRecordId: "project-demo-acme-spring-summit",
      optionName: "Option A",
      projectStatus: "active",
      owner: "Jordan Lee",
      createdAt: hoursAgo(now, 24 * 12),
      updatedAt: hoursAgo(now, 1),
      draft: acmeDraft,
      revisions: [
        { createdAt: hoursAgo(now, 24 * 6), draft: acmeFirstDraft },
        { createdAt: hoursAgo(now, 24 * 2), draft: acmeDraft },
      ],
    },
    {
      id: "estimate-demo-globex-a",
      projectRecordId: "project-demo-globex-partner-expo",
      optionName: "Option A",
      projectStatus: "active",
      owner: "Jordan Lee",
      createdAt: hoursAgo(now, 24 * 6),
      updatedAt: hoursAgo(now, 26),
      draft: globexA,
      revisions: [],
    },
    {
      id: "estimate-demo-globex-b",
      projectRecordId: "project-demo-globex-partner-expo",
      optionName: "Option B",
      projectStatus: "active",
      owner: "Jordan Lee",
      createdAt: hoursAgo(now, 24 * 5),
      updatedAt: hoursAgo(now, 25),
      draft: globexB,
      revisions: [],
    },
    {
      id: "estimate-demo-initech-a",
      projectRecordId: "project-demo-initech-dev-days",
      optionName: "Option A",
      projectStatus: "active",
      owner: "Jordan Lee",
      createdAt: hoursAgo(now, 24 * 14),
      updatedAt: hoursAgo(now, 24 * 3),
      draft: initechDraft,
      revisions: [{ createdAt: hoursAgo(now, 24 * 3), draft: initechDraft }],
    },
  ]
}
