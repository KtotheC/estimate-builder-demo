# Rate Card Lifecycle

Rate cards are customer-owned fiscal-year cards. A customer can have FY27, FY28, FY29, and
future cards, and **more than one fiscal year can be active at the same time** — fiscal years
overlap in real quoting (FY27 covers near-term events while FY28 is already the card for
events booked into next year). The PM picks which active card an estimate uses in the
builder; picking a card re-prices the estimate and freezes that card as its snapshot.

## Invariants

- Draft cards are editable.
- Active cards are live for new estimates; admins may still edit them during setup.
- Archived cards are historical and are not editable.
- Publishing a draft makes it active. Other active fiscal years are unaffected; retiring a
  fiscal year is an explicit Archive.
- Unpublishing an active card returns it to draft.
- Existing estimates must not be recalculated from a newer active card.

## Estimate Pricing Snapshots

An estimate stores a price-book snapshot when it is created or when the PM explicitly changes rate card. The snapshot carries the selected card label, status, currency, and planning rates. Staff rows and equipment rows already store their captured rates on the estimate itself.

This means:

- New estimates use the current active FY card.
- Existing estimates continue using their stored snapshot, even after a later FY card becomes active.
- Re-rating an existing estimate should be an explicit user action, not an automatic side effect of publishing a rate card.

## Supabase Write Boundary

The database already has the right safety shape: rate child rows require a draft price-book version, and RLS restricts catalog writes to admins. The remaining production write path should be implemented as admin RPCs so multi-table operations are atomic:

- Create customer and initial draft card.
- Draft from active.
- Save draft rates, equipment, rules, expenses, and tax policy.
- Publish a draft without changing other active fiscal-year cards.
- Unpublish an active card back to draft.
- Archive draft or active cards explicitly. Restore returns an archived card to draft
  (prior status is not stored), so publishing is always an explicit follow-up step.
- Delete only unreferenced draft/archive cards.
