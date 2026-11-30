# Estimate Value Dashboard

## Purpose

Estimate Value is an operational view of open estimate value. It is not a
weighted sales forecast and it does not attempt to predict revenue.

The dashboard answers:

- How much estimate value is still in Draft?
- How much is Active?
- In which event months does that value land?
- Which customers account for the most open value?
- How many projects are represented?

## Status Model

The primary statuses are:

- **Draft**: the representative estimate option is still editable as a draft.
- **Active**: the representative option has progressed beyond Draft. Existing
  `review` and `sent` records are included in this reporting bucket.

Archived projects and estimates with `closed` or `void` status are excluded.
The underlying statuses remain unchanged; this is a reporting presentation
only.

## Project And Option Accounting

Estimate options are alternatives, not additive project value. The dashboard
selects one representative option per project before calculating money:

1. An Active option (`review`, `sent`, or another non-Draft open status) beats
   a Draft option.
2. Within the winning status group, the highest-value option wins.
3. The most recently updated option breaks equal-value ties.

Only the representative option contributes monetary value or counts. Alternate
options remain available inside the project but are not represented separately
on this dashboard.

Projects are grouped by `projectRecordId`. Records without a project record use
their client draft or estimate ID so unrelated unsynced drafts are never
collapsed together.

## Month Assignment

Each representative option is assigned to:

1. Event end month
2. Event start month when no end date exists
3. Last-updated month when neither event date exists
4. **Undated** when none of those values is usable

## Dashboard Surfaces

- KPI row: Active, Draft, Total open.
- Monthly chart: stacked Active and Draft value.
- Monthly table: status totals plus project and option counts.
- Customer table: total open value and the same status split.

Currency, PM, and Client are single-select filters. Search matches owner,
customer, project ID/name, and market. Status filters are applied after the
representative option is selected so alternate drafts cannot replace a
reviewed option in the totals.
