# Estimate Builder Demo

A web app for pricing event technology projects: staffing, planning, expenses and rental equipment
across multiple venues, with a client-ready PDF at the end.

**Try it: [estimate-builder-demo.vercel.app](https://estimate-builder-demo.vercel.app)**

This is a public demo of a tool I built for my employer. **Every name, price and address in it is
made up** (see [DEMO_DATA.md](DEMO_DATA.md)). It runs entirely in your browser: no sign-in, no
server, nothing is sent anywhere.

## The problem

Project managers priced multi-venue event shows in an Excel workbook. It worked until it didn't:

- a deleted or overwritten formula could quietly put a wrong price in front of a client;
- old copies of the workbook drifted apart, so two people could price the same item differently;
- building an estimate meant sitting at a desk with the right version of the file.

## What the app does

- **One price list.** Every line is priced from a single rate card (labor, planning, expenses,
  equipment), with US and UK markets and fiscal-year versions. Admins maintain the rate cards;
  estimators can't change prices by accident.
- **Staff grid.** Add areas (venues, halls, cities), add positions priced from the rate card, and
  schedule each one day by day with a drag-to-select grid. Totals roll up per position, per area
  and overall.
- **Planning, expenses and equipment.** Fixed planning phases, travel and lodging derived from the
  staffing, and per-area rental equipment from a catalog. Customer-owned assets are tracked
  separately and kept out of the totals.
- **Totals you can trust.** All money is computed in one pure module,
  [`src/lib/estimate-totals.ts`](src/lib/estimate-totals.ts), and an audit checks that every
  rollup agrees before an estimate is shared.
- **Review, versions and PDF.** Lock an estimate, keep revision history, compare versions, and
  download a client-facing estimate or invoice PDF.
- **Roles.** Estimator, admin and read-only admin, enforced by row-level security when a database
  is connected.
- **Works on a phone.** The workspace is usable on a small screen.

## Stack

- Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4 with shadcn-style components
- Supabase (Postgres, row-level security, auth) when connected; `localStorage` in demo mode
- jsPDF for the client PDFs
- Node's built-in test runner for the pricing engine and data mapping tests
- Deploys to Vercel

## How it was built

I'm the only developer. I defined the problem, designed the workflow and the data model, and built
it with **Claude Code** and **OpenAI Codex** as coding agents: I write the specs and rules, the
agents write much of the code, and I review, test and ship it. The repo's
[AGENTS.md](AGENTS.md) and [docs/architecture.md](docs/architecture.md) are the kind of written
rules the agents work from.

## Run it

Requires Node 20+.

```bash
npm install
npm run dev      # http://localhost:3000, demo mode with sample data
npm test         # pricing engine and mapping tests
npm run build
```

No environment variables are needed for the demo. To connect your own Supabase project, copy
`.env.example` to `.env.local`, fill in your project's URL and publishable key, and apply
`supabase/schema-bootstrap.sql` to an empty project.

## Project layout

| Path | What it is |
|---|---|
| `src/lib/estimate-totals.ts` | The pricing engine: every total is computed here |
| `src/components/workspace/` | Staff grid, planning, expenses, equipment, review and PDF views |
| `src/lib/supabase/` | Optional database access (pricing, estimates, profiles) |
| `supabase/migrations/` | Ordered schema history, with row-level security policies |
| `scripts/test-*.mjs` | Tests |
| `docs/` | Architecture and lifecycle notes |
