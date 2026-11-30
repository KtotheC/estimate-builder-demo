<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Project rules

Read [docs/architecture.md](docs/architecture.md) for the runtime, estimate lifecycle, money model,
synchronization boundaries and access controls.

- This is a demo with made-up data. All sample names and prices come from [DEMO_DATA.md](DEMO_DATA.md).
- All money is computed in `src/lib/estimate-totals.ts`. Keep it pure and keep `npm test` passing.
- Never commit `.env.local` or any real keys.
- Use expand/contract ordering for schema changes: add the backwards-compatible schema first, then
  ship code that uses it, and remove old schema only after nothing reads it.
- `supabase/schema-bootstrap.sql` is generated from `supabase/migrations/` (`npm run db:build-bootstrap`)
  and is only for a new, empty project.
