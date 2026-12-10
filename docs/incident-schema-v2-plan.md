# Incident Schema v2: Implementation Plan (Claude Code handoff)

Owner: Cameron (App Support, moving toward SRE). Drafted 2026-10-19. **Revised 2026-11-16** (rev 2: tracker requirements, engaged timestamp, impact split, detection method, root-cause taxonomy, recurrence, Excel import, reporting views).
Read `AGENTS.md` and `CLAUDE.md` in the repo root first. Then read this file end to end before editing anything.

> **Status (2026-12-01).** Rev 1 of this plan shipped in commit `aea6330`: Step 0, the five rev-1 timestamps with sources, `postmortem_url`, `deploy_triggered`, the acknowledge endpoint, the metrics library with Vitest, the metric cards, and Step 9 (shims retired). Rev 2 work continues from there.
>
> **Deviation decided by Cameron (2026-12-01):** timestamp order checks stay **warnings, not errors**. They live in `getTimestampOrderWarnings` (`lib/incidentMetrics.ts`), never block Save, and are **not** in Zod `superRefine`. Out-of-order incidents are included in the metrics, flagged, and listed with Fix links. The `superRefine` rules for `relatedIncidentId` (implies `recurring`, not self) are real validation and do go in Zod.
>
> **Superseded by section 9 (Reporting folds into Overview).** Kept for history. **Checkpoint C feedback (2026-12-07), overrides Step 7:** the Reporting tab drops the previous-period comparison and % change, shows no n values (cards still say "Insufficient data" and table cells are still greyed when n < 3), and the month-by-month chart shows incident counts only. Monthly median time to resolve may be added back later. `previousPeriod` stays in `lib/dateRanges.ts` (tested) in case the comparison returns.

## 1. Goal

Turn the incident tracker into the system of record for incidents and incident metrics, replacing the Excel log Cameron maintains today. Excel and the portal run side by side until the parity check passes, so manual entry stays a first-class path.

Requirements:

- Track MTTx data: detect, acknowledge, engage, mitigate, resolve.
- Hold **at least 1 year** of history for comparison and performance evaluation. Nothing is ever auto-deleted; history grows past 1 year naturally.
- Fast entry of new incidents (Cameron is the only person entering incidents for now).
- Filter by last 3 months, 6 months, 12 months, YTD, custom range, and month-by-month. **3- and 6-month lookbacks are the primary evaluation views**; month-by-month is informational only.
- Group by audience, impact level, root cause, root-cause category, detection method, internally caused, and recurring.

This plan covers: schema, form, metrics, the Excel import, and reporting views. Everything else is out of scope (section 8).

## 2. Settled decisions (do not re-litigate)

**Timestamps**

| Field | Meaning |
|---|---|
| `impact_start` | When users were first affected, or when the degradation began for no-impact incidents (often an estimate, sometimes known only from the postmortem) |
| `detected_at` | First signal reached a human or system that triggered response (alert fired, or someone reported it) |
| `acknowledged_at` | A human saw the signal and took ownership. Can happen on a phone, away from a workstation. **Silent in tooling**, so manual by nature |
| `engaged_at` | A human actually began validating and responding (roughly when the Pre-NOC/NOC channel opens). Excel column "Incident Response Initiated" |
| `mitigated_at` | User impact ended (rollback, failover, restart). Maps to Excel "Mitigation" columns |
| `resolved_at` | Cause fixed and incident closed. Maps to Excel "Closure" columns |

Acknowledged and engaged are deliberately separate: someone can acknowledge at 11:15 from a phone and only engage at 12:00. The gap measures the cost of having no on-call coverage.

**Metrics (always computed in code, never stored)**

- MTTD = `detected_at - impact_start`
- MTTA = `acknowledged_at - detected_at`
- Time to engage = `engaged_at - acknowledged_at`
- Time to mitigate = `mitigated_at - impact_start`
- Time to resolve = `resolved_at - impact_start`
- Report **median, p90, mean and n** for each. Exclude nulls from every calculation and always show n.
- Percentile method: nearest-rank. Document it in a code comment.
- Never label anything plain "MTTR". The name is ambiguous.

**Time zone**

- Store all timestamps as `timestamptz` (UTC).
- All reporting (range boundaries, month grouping, "today", YTD) uses the IANA zone **`America/Phoenix`**, defined once as a constant in `lib/reportingTimezone.ts`. Never hardcode a `-7` offset.
- Form input and display use the browser's local time.

**Classification fields**

| Field | Values | Notes |
|---|---|---|
| `audience` | `internal`, `external`, `both` | Who the affected service serves. Always filled, even when nobody was actually affected |
| `impact_level` | `none`, `degraded`, `outage` | Whether users actually felt it. `none` incidents are still incidents and are included in metrics by default |
| `detection_method` | `datadog`, `betterstack`, `internal_tooling`, `internal_team_member`, `client_report`, `partner_report` | How the team first learned of it. `internal_tooling` = an engineer's own monitoring outside Datadog/BetterStack |
| `detection_detail` | free text | e.g. which internal tool, which client |
| `cause` (existing) | free text with suggestions | The specific root cause ("Disk space", "DNS", "Secret Key"). Groupable. The control suggests values already in use so labels don't drift |
| `root_cause_category` | see below | Required, defaults to `unknown` |
| `vendor` | free text | Third party involved, as cause or trigger (Mailgun, Azure, a partner) |
| `das_caused` (existing) | boolean | Internally caused |
| `deploy_triggered` | nullable boolean | Narrower than the Change category: true only for a release/deploy. null = unknown |
| `recurring` | boolean, default false | Standard SRE definition: **the same underlying root cause** caused a previous incident. Same symptom with a different cause is NOT recurring |
| `related_incident_id` | nullable FK to `incidents.id` | Optional link to the earlier incident. If set, `recurring` must be true. `recurring` can be true without a link (predecessor predates the tracker) |
| `postmortem_url` | https URL or empty | |

**Root-cause categories** (`lib/rootCauseCategories.ts`, one const array of `{ value, label, description }`)

| Value | Label | Covers |
|---|---|---|
| `change` | Change | Code deploys, config changes, IaC/Terraform changes, DNS changes, new requirements we introduced |
| `credentials_expiration` | Credentials & Expiration | Expired secrets, keys, licenses, certificates, passwords |
| `infrastructure` | Infrastructure / Server | Server or host faults not caused by a change or capacity |
| `capacity` | Capacity | Disk, memory, CPU, connection or quota exhaustion (saturation) |
| `data` | Data / Database | Database faults, data pipeline problems |
| `vendor` | Third-party / Vendor | Cloud provider outages, partner and vendor failures outside our control |
| `unknown` | Unknown / Under investigation | Root cause not yet determined |

Classification rule: the category is the cause the team could act on. If a vendor event led the team to change settings and that change later caused the incident, the category is `change` and `vendor` records the vendor.

**Other decisions**

- Every timestamp has a **source** column: `manual | betterstack | datadog | estimated`. Six text columns, default `manual`.
- Null timestamps mean the incident is still open or the value is unknown.
- No database CHECK constraints on timestamp order, because `impact_start` is often an estimate. Do soft validation in Zod `superRefine`, only when both values are present: `acknowledged >= detected`, `engaged >= acknowledged`, `mitigated >= impact_start`, `resolved >= mitigated`.
- `alertSrc` is replaced by `detection_method`. `alerted` is no longer stored: it is derived as `detection_method in (datadog, betterstack, internal_tooling)`.
- **Existing database data is seed-only and fake.** TRUNCATE is safe. Real history arrives through the Step 8 import.

## 3. Working agreements

- Cameron prefers simple, fully understood code over abstractions. Explain each non-obvious piece briefly.
- Check intent before changing existing code. Cameron has corrected over-eager edits before.
- Command examples use bash syntax, not PowerShell.
- No commits, pushes, or non-local database migrations without asking.
- UI work follows the DAS design system (`.claude/skills/das-design-system.md`) and existing shadcn components. Reuse `DatePickerField` and `TimePickerField` from `IncidentModal.tsx`.
- **Stop at each CHECKPOINT** and wait for Cameron's review.

## 4. Stack notes

Next.js 16 (App Router), Drizzle ORM 0.45 + drizzle-kit 0.31, PostgreSQL, Zod 4, TanStack Query, Zustand, shadcn/ui, Plotly, NextAuth v5 with Entra, Pino. No test framework exists yet. Local dev Postgres: `docker-compose.dev.yml`.

## 5. Steps

### Step 0: Repo hygiene (Cameron does this, or confirm it is done)

1. Add `.gitattributes` with `* text=auto`, then renormalize (143 files show as modified only because of CRLF line endings).
2. Untrack `.vs/` and `.claude/settings.local.json` (`git rm -r --cached`), and add both to `.gitignore`.
3. Create branch `feature/incident-schema-v2`.

### Step 1: Schema and migration

1. Edit `db/schema.ts` (incidents table):
   - **Keep:** id, product, function, owner, lead, severity, title, cause, dasCaused, createdAt, updatedAt.
   - **Drop:** date, startTime, closeDate, closeTime, resolutionDate, resolutionTime, downtime, alerted, alertSrc.
   - **Add timestamps:** `impactStart` (notNull), `detectedAt`, `acknowledgedAt`, `engagedAt`, `mitigatedAt`, `resolvedAt` (nullable). All `timestamp(..., { withTimezone: true })`.
   - **Add sources:** `impactStartSource`, `detectedSource`, `acknowledgedSource`, `engagedSource`, `mitigatedSource`, `resolvedSource` (text, notNull, default `"manual"`).
   - **Add classification:** `audience` (text, notNull), `impactLevel` (text, notNull), `detectionMethod` (text, notNull), `detectionDetail` (text, default `""`), `rootCauseCategory` (text, notNull, default `"unknown"`), `vendor` (text, default `""`), `deployTriggered` (boolean, nullable), `recurring` (boolean, notNull, default false), `relatedIncidentId` (integer, nullable, references `incidents.id`, `onDelete: "set null"`), `postmortemUrl` (text, default `""`).
   - Enum-like values are text columns validated by Zod, not Postgres enums, so adding a value later needs no migration.
   - **Indexes:** replace `incidents_date_idx` with `incidents_impact_start_idx`. Add `incidents_related_incident_idx` on `relatedIncidentId`.
2. Run `npm run db:generate`. If drizzle-kit asks whether a new column is a **create** or a **rename** of a dropped one, always answer **create**.
3. Edit the generated SQL so its first statement is `TRUNCATE "incidents" RESTART IDENTITY;`.
4. Confirm the new journal `when` value is greater than 1778884241108 (migration 0003). Do not touch migration 0001's journal entry.

**CHECKPOINT A:** show Cameron the final SQL and wait for approval. Then apply it with `npm run db:migrate` to the **local** dev database only, and verify migrations apply cleanly from an **empty** database.

### Step 2: Types, Zod, and mapping

- `types/incident.ts`: new `Incident` shape with ISO string timestamps, `*Source` fields, and the classification fields from section 2.
- Keep three **derived, deprecated** fields so existing views keep working until Step 9:
  - `date`: the **America/Phoenix** `YYYY-MM-DD` of `impactStart`.
  - `downtime`: minutes from `impactStart` to `mitigatedAt`, or 0 if null.
  - `outage`: minutes from `impactStart` to `resolvedAt`, or 0 if null.
- Add a derived (not stored) `alerted` boolean per section 2.
- `schemas/index.ts`: update `DbIncidentSchema` and `IncidentFormSchema`. Timestamps are nullable ISO datetime strings, enums use `z.enum`, `postmortemUrl` accepts an https URL or an empty string. `superRefine` checks: the timestamp order rules; `relatedIncidentId` set implies `recurring` is true; `relatedIncidentId` is not the incident's own id. Leave the unused UUID-based `IncidentSchema` alone.
- `lib/incidentDb.ts`: rewrite `rowToIncident`, `formToInsert` and `incidentToFormValues`. Check `IncidentModal.tsx` for imports of `localDateTimeToUTC` before deleting it.

### Step 3: API

- `/api/incidents` and `/api/incidents/[id]` keep their Admin/Viewer rules and use the updated schemas. On create/update, if `relatedIncidentId` is set, verify that incident exists and has an earlier `impactStart`, else return 400.
- Add `POST /api/incidents/[id]/acknowledge` and `POST /api/incidents/[id]/engage`. Both are **Admin-only**, set the timestamp to `now()` with source `"manual"`, and are **idempotent**: if the value is already set, return the incident unchanged.
- Add `GET /api/incidents/causes`: distinct non-empty `cause` values with counts, for the suggestion control.

### Step 4: Form UI

`components/incident/IncidentModal.tsx`:

- **Quick start mode** for new incidents: title, product, severity, impact start (defaults to now), detected (defaults to now), detection method, audience. Everything else is filled in later via edit. The full form stays available via a toggle.
- Full form: six date + time pairs, each with a small source select; read-only live durations (MTTD, MTTA, time to engage, time to mitigate, time to resolve).
- Classification inputs: audience, impact level, detection method + detail, cause (combobox with suggestions from `/api/incidents/causes`, free text allowed), root-cause category (select, each option shows its description), vendor, internally caused, deploy-triggered (Unknown / Yes / No), recurring checkbox + related incident picker (searchable by title and date, enabled only when recurring is checked), PM link.
- **Acknowledge** and **Start response** buttons for incidents missing those timestamps (modal and table row), calling the Step 3 endpoints.

`IncidentManagementTable.tsx`: add a PM link icon column (`target="_blank"`, `rel="noopener noreferrer"`) and a recurring indicator that links to the related incident when one is set.

**CHECKPOINT B:** Cameron reviews the form in the browser.

### Step 5: Metrics and date-range library, with tests

- `lib/incidentMetrics.ts`: pure functions for null-safe durations, per-incident derived values, and aggregates (mean, median, nearest-rank p90, n). Flag negative durations; never silently drop them.
- `lib/dateRanges.ts`: pure functions that turn a preset (`3m`, `6m`, `12m`, `ytd`, `custom`) plus "now" into `{ start, end }` instants using America/Phoenix, plus `previousPeriod(range)` (same length, immediately before) and month bucketing. Pass "now" in as an argument so tests are deterministic.
- Add Vitest (`npm i -D vitest`) and a `test` script. Hand-computed fixtures must cover: cross-midnight incident; an incident at 18:30 Phoenix on the last day of a month (must land in that month, not the next); all-null metric; single sample; even and odd counts for median; p90 with small n; YTD on January 1; custom range with start after end (rejected).

### Step 6: Metric cards

In `ProcessView.tsx`, replace the "mean of downtime" MTTR chart with cards for MTTD, MTTA, time to engage, time to mitigate and time to resolve. Each card shows median, p90, mean and n, and says "insufficient data" when n < 3.

### Step 7: Reporting views

New reporting page (or tab), all driven by one range selector:

- **Range selector:** Last 3 months, Last 6 months, Last 12 months, YTD, Custom. Default: Last 6 months. The selected range is kept in the URL query string so a view can be bookmarked.
- **Comparison:** each metric card shows the selected range next to the previous equal-length period, with n for both. No percentage-change arrow when either n < 3.
- **Group by:** audience, impact level, root-cause category, cause, detection method, internally caused, recurring, product, severity. Each group row shows incident count and median / p90 / n for time to mitigate and time to resolve.
- **Month by month:** incident count per month (Phoenix months) and median time to resolve per month, with n shown per month. Label the chart as informational.
- **Toggle:** include or exclude `impact_level = none` incidents (default include).
- Reuse Plotly and existing chart components where possible.

**CHECKPOINT C:** Cameron reviews the reporting views with seed data.

### Step 8: Excel import and parity check

> **Status (2026-12-08):** script built (`scripts/import-incidents.ts`, logic in `lib/incidentImport.ts`, 12 tests).
> - It reads the sheet's own headers (e.g. "Incident Start", "Mitigation Time", "Incident Closure"), not the "Combined …" names below, and maps them as described in README "Importing the Excel incident log".
> - Cameron decided the added columns are optional rather than required. Defaults:
>   - audience and impact from "Internal or External Users Impacted" (0–3);
>   - detection method from "Notification Method";
>   - category from a cause lookup.
> - Product aliases: CDXP, SMRM.
> - Verified with a dry run on sample rows against the local DB.
> - **2026-12-08:** Cameron imported the full log into the local DB.
> - Next:
>   - set the real outages (rows import as degraded);
>   - review the categories (Cloud Services, DNS, Logging, Connector were guesses);
>   - the section 6 acceptance checks, including parity against MTTX_Data.

Cameron prepares a cleaned CSV export of the `Incident_tracking_main` sheet with these **added** columns: `audience`, `impact_level`, `root_cause_category`, `vendor`, `detection_method`, `related_row` (row number of the related incident in the same CSV, or blank).

`scripts/import-incidents.ts` (run with `npx tsx`):

- `--dry-run` (default): parse, map, validate with the Zod schema, and print every row with computed metrics plus any warnings. Writes nothing.
- `--commit`: insert in one transaction, in two passes (insert rows, then set `relatedIncidentId` from `related_row`). Abort the whole import on any validation error.
- Excel times are Phoenix local time: convert with America/Phoenix.

Column mapping:

| Excel column | Field |
|---|---|
| Combined Incident Start Date Time | `impactStart` |
| Initial Detection (Alert) Notification (MST) | `detectedAt` |
| Acknowledgement of Alert (MST) | `acknowledgedAt` |
| Incident Response Initiated (MST) | `engagedAt` |
| Combined Mitigation Date Time | `mitigatedAt` |
| Combined Incident Closure Date Time | `resolvedAt` |
| Function, Incident Severity Level, Product, Incident Title | `function`, `severity`, `product`, `title` |
| Root Cause | `cause` |
| Internally Caused (0/1) | `dasCaused` |
| Recurring Issue (0/1) | `recurring` |
| added columns | as named |

All imported timestamp sources are `manual`. Warnings (not errors): the Excel "Internal Alert" flag disagrees with the derived `alerted`; `recurring` is 1 with no `related_row` (allowed, just listed).

**Parity check:** a `--parity` flag prints, per month, incident count, mean and median MTTD / MTTA / time to mitigate / time to resolve, in the same layout as the Excel `MTTX_Data` sheet, so Cameron can compare them by eye. Differences are expected only where Cameron corrected data during cleanup.

**CHECKPOINT D:** Cameron reviews the dry-run output and the parity report before `--commit`, which runs against the **local** database only.

### Step 9: Retire the shims

Move remaining charts and tables off `date`, `downtime` and `outage` onto the new fields (`OverviewView`, `ProductsView`, `IncidentsView`, `QuickStats`, `IncidentManagementTable`). Then delete the three derived fields from the type.

### Step 10: Seed data and docs

- Replace `db/seed.ts` and `lib/incidentData.ts` with 4 to 6 clearly fake rows titled "[SAMPLE] ...". Cover: an alert-detected UI outage; a partner-reported incident with ~24h MTTD; an open incident with null timestamps; a deploy-triggered incident; an `impact_level = none` incident; a recurring incident linked to an earlier sample row. Update `sample_incidents.csv` to match.
- Update `README.md` and `CLAUDE.md` with the section 2 definitions, the category table, the recurrence definition, and how to run the import.

## 6. Acceptance checks

- `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm test` all pass.
- A fresh database migrates cleanly from empty.
- Create, edit and delete work for Admin, and Viewer is read-only.
- An open incident (null timestamps) renders without errors and is excluded from the metrics it lacks.
- Acknowledge and Start response stamp the time once and never overwrite an existing value.
- An incident at 18:30 Phoenix on the 31st is counted in that month in every view.
- A hand-calculated metric for the sample rows matches the metrics view.
- The import dry run on Cameron's CSV produces no errors, and the parity report matches the Excel sheet except where data was corrected.
- No secrets in the diff, and `.env.local` stays untracked.

## 7. Known issues to leave alone for now

- `lib/status-data.ts` watches AWS **us-east** RSS feeds, but the products run mostly in **US West**. Belongs to the vendor-status work.
- The migration 0001 journal timestamp is out of order. Do not "fix" it.

## 8. Out of scope

SLO/SLI registry and burn-rate views; persisting vendor events and linking them to incidents; Better Stack or Datadog timestamp import; moving the repo; deployment (`deploy.sh`, Azure Container Apps); alerting of any kind.

**Outside the code (Cameron, not Claude Code):** before the portal replaces Excel, confirm where the production Postgres database lives, that automated backups exist, and that a test restore actually works.

## 9. Overhaul: fold Reporting into Overview (decided 2026-12-07, after Checkpoint C)

**Why.** The Reporting tab duplicated the Overview (monthly chart, cause grouping, internally caused, alert coverage). The real need is the Overview with 3 / 6 / 12-month lookbacks. Primary users: Cameron and the team, watching trends and health and spotting recurring or look-alike incidents. Later (roadmap) this page also feeds the MSR (heatmaps, month-to-month trends). Do this **before Step 8** (the Excel import).

**9.1 Range filter replaces Year / Month (all tabs).**
- The FilterBar's Year and Month selects become one **Range** select: Last 3 months, Last 6 months (default), Last 12 months, Last month, Calendar year (with a year select), YTD, Custom (start and end dates).
- "Last month" is the previous full Phoenix calendar month. "Calendar year" is Jan 1 to Dec 31 Phoenix time. Both go into `lib/dateRanges.ts` `getRange()`, with tests.
- Product, Severity and Ownership filters stay. Add the **Include no-impact incidents** checkbox (default on) to the FilterBar.
- The range applies to every tab (Overview, Products, Process & Reliability, All Incidents) through `useIncidentStore`. The range and the no-impact toggle live in the URL (`range`, `start`, `end`, `year`, `noimpact`; defaults omitted), so views can be bookmarked.

**9.2 Overview changes.**
- **Incidents by Month** always shows the **last 12 Phoenix months** (empty months included), whatever range is picked. It still follows Product / Severity / Ownership / no-impact. Label it "Last 12 months". It groups by year and month (today it groups by month name only, which merges years). Reuse `monthlyBreakdown`.
- **Root Cause Categories** pie groups by `rootCauseCategory` (today it wrongly groups by free-text `cause`).
- **Breakdown** table moves from Reporting into Overview, above the Incident Log: group-by select, count, median and p90 for time to mitigate and time to resolve, no n shown, cells based on fewer than 3 incidents greyed.
- Incident Log: drop the duplicate "DAS Caused" column (same field as "Ownership").
- Reporting's median cards are **not** ported: Process & Reliability already has them.

**9.3 Delete the Reporting and All Incidents tabs.** Remove `ReportingView.tsx` and `IncidentsView.tsx`, their tabs in `ViewTabs`, the `reporting` / `incidents` view ids, and the `isReporting` special case in the page. Old `?view=` links fall back to Overview. All Incidents was redundant with the Overview's Incident Log and `/admin/incident-management` (Cameron, 2026-12-07).

> **Status (2026-12-07):** 9.1–9.3 done (tests, `tsc`, lint and build pass); Cameron approved the Overview at Checkpoint C2. The Process & Reliability "Alert Coverage by Month" chart was also moved to year-month buckets so a range crossing a year does not merge months.
>
> **Status (2026-12-07):** 9.4 done. Migration `0006_fair_goblin_queen` (table + the 7 rows) applied locally by Cameron. API, validation, `RootCauseCategoryField` in the modal, and DB-sourced labels on the pie and Breakdown are in; tests, `tsc`, lint and build pass. Awaiting Cameron's browser check of adding a category. Step 8 (import) must validate categories against the table too.

**9.4 Root-cause categories become editable data.**
- New table `root_cause_categories`: `value` (text primary key, a slug such as `network`), `label`, `description`, `sort_order`, `active` (boolean, default true). The migration inserts the current 7 rows. `incidents.root_cause_category` stays a text column holding the value. Existing incidents are untouched.
- `GET /api/root-cause-categories` (anyone signed in) and `POST` (Admin: add one). Incident POST/PUT check that the category exists (400 otherwise) instead of the Zod enum. `RootCauseCategory` becomes `string`.
- Adding: an **"+ Add category"** option in the incident modal's category select opens a small inline form (label and description; the value is generated from the label). Renaming, reordering and deactivating are left to `npm run db:studio` for now. Deactivated categories are hidden from the form but still show on old incidents. There is no delete.
- `unknown` stays the default and cannot be deactivated.
- **Migration:** Cameron runs `npm run db:generate` in his own terminal. Review the SQL before `npm run db:migrate` (local only).

**9.5 Docs and checks.** Update README and CLAUDE.md. `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build` must pass. **CHECKPOINT C2:** Cameron reviews the Overview in the browser.

## 10. Roadmap context (for later sessions)

1. Incident schema v2, metrics, reporting views and Excel import (this plan)
2. One month of side-by-side running with Excel, then retire Excel
3. Vendor event persistence with `first_seen_at`, region awareness, and links to incidents
4. SLO registry that reads good and total events from Better Stack or Datadog. It is a viewer, not an alerting system.
