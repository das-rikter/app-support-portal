# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```bash
npm run dev       # Start development server (localhost:3000)
npm run build     # Production build
npm run start     # Start production server
npm run lint      # Run ESLint
npm test          # Run unit tests (Vitest)
npm run db:generate  # Generate Drizzle schema migrations (interactive: the user must run it in their own terminal; always answer "create" for new columns)
npm run db:migrate   # Run pending database migrations
npm run db:studio    # Launch Drizzle Studio UI
npm run db:seed      # Insert 5 fake [SAMPLE] incidents
```

Tests use Vitest 3 (pinned below 5, because Vitest 5 requires `@types/node` ≥ 22 and the project uses 20). Test files sit next to the code as `*.test.ts`. `vitest.config.ts` maps the `@/` alias. Tests cover pure logic only (`lib/incidentMetrics.ts`, `lib/incidentUtils.ts`); there are no component or API tests.

## Architecture

This is a Next.js App Router application using route groups:
- `app/(auth)/` - Unauthenticated routes (login page)
- `app/(main)/` - Protected routes; layout wraps pages with header and sidebar
- `app/(main)/admin/` - Admin-only routes; layout redirects non-admins

### Pages

| Route | Description |
|-------|-------------|
| `/` | Better Stack uptime dashboard — fetches from `/api/betterstack/monitors`, shows per-group/monitor status, auto-refreshes every 60s |
| `/status` | Partner Status dashboard — live third-party vendor status (infrastructure + ad platforms); fetches from `/api/vendor-status`, auto-refreshes every 5 min |
| `/incident-tracking` | Incident analytics with filtering (Overview, Product & Ownership, Process & Reliability, All Incidents tabs); Process & Reliability holds the MTTD/MTTA/time-to-mitigate/time-to-resolve cards |
| `/weekly-bug-report` | Weekly bug report view with Jira integration |
| `/cdxp-job-status` | CDXP SSIS job health dashboard — queries etl01/SSISDB via `mssql`, shows per-job cards with sparklines, running jobs, and recent failures; auto-refreshes every 5 min |
| `/admin/users` | User management: role change, delete (Admin only) |
| `/admin/incident-management` | Full incident CRUD table (Admin only): Add/Edit modal, Acknowledge button, postmortem link column |

**Authentication** uses NextAuth v5 (beta) with Microsoft Entra ID. The `auth()` server function gates protected layouts. The JWT callback in `lib/auth.ts` upserts the user into the database on sign-in and assigns Admin/Viewer roles — users in `AUTH_ADMIN_EMAILS` (comma-separated env var) get the Admin role; all others get Viewer. Role is stored in the JWT token and `session.user.role`.

**Database** uses PostgreSQL with Drizzle ORM. Schema is in `db/schema.ts` (incidents + users tables). Connection singleton is in `db/index.ts`. Config is in `drizzle.config.ts`. Seed script at `db/seed.ts` inserts 5 clearly fake `[SAMPLE]` incidents from `lib/incidentData.ts` (alert-detected, partner-reported, open, deploy-triggered, out-of-order). DB helper functions are in `lib/incidentDb.ts` (`rowToIncident` converts Drizzle `Date`s to ISO strings). The `users` table stores each user's role on first sign-in; after that the stored role wins over `AUTH_ADMIN_EMAILS`.

**Data fetching** uses TanStack React Query. Custom hooks in `hooks/` encapsulate query/mutation logic:
- `hooks/useIncidents.ts` — `useIncidents`, `useCreateIncident`, `useUpdateIncident`, `useDeleteIncident` (calls internal `/api/incidents` routes)
- `hooks/useUsers.ts` — `useUsers`, `useUpdateUserRole`, `useDeleteUser`
- `hooks/useBugReports.ts`, `hooks/useBugMetrics.ts` — bug report data and metrics
- `hooks/useJiraIssues.ts` — Jira issue fetching
- `hooks/useVendorStatus.ts` — third-party vendor status; refetches every 5 min, no window-focus refetch
- `hooks/useScrollSpy.ts` — scroll-based section detection

The `QueryProvider` is set up in `components/providers/QueryProvider.tsx`.

**State management** uses Zustand. Three stores:
- `store/useAppStore.ts` - Global UI state (sidebar open/closed, notifications)
- `store/useBugReportStore.ts` - Bug report view/filter state
- `store/useIncidentStore.ts` - Incident view/filter state

**Validation** uses Zod. Schemas live in `schemas/index.ts` and types are derived via `z.infer<>`.

**UI components** are shadcn/ui (Radix UI) in `components/ui/`. Add new ones with the shadcn CLI: `npx shadcn@latest add <component>`. Feature components are organized by domain: `components/bug-report/`, `components/incident/`, `components/layout/`, `components/status/`.

**Styling** uses Tailwind CSS v4 with CSS variables. Each feature area also has a scoped `.css` file (e.g., `bug-report.css`, `incident-tracking.css`). Global styles are in `app/globals.css`. Shared button/element class strings are in `lib/styles.ts`.

**Logging** uses Pino. Logger is configured in `lib/logger.ts`. Controlled via `LOG_LEVEL` and `LOG_TO_FILE` env vars. Logs are written to `logs/`.

## Incident Schema and Metrics

Lifecycle timestamps are `timestamptz` (UTC) in the DB and ISO strings in the API, the `Incident` type and `IncidentForm`. Only `impact_start` is required; null means open or unknown.

| Field | Meaning |
|---|---|
| `impact_start` | When users were first affected (often an estimate, sometimes known only from the postmortem) |
| `detected_at` | First signal reached a human or system that triggered response (alert fired, or partner or client reported it) |
| `acknowledged_at` | A human began responding. Silent in tooling, so manual by nature |
| `mitigated_at` | User impact ended (rollback, failover, restart) |
| `resolved_at` | Cause fixed and incident closed |

- Each timestamp has a `*_source` text column: `manual | betterstack | datadog | estimated` (default `manual`; values in `TIMESTAMP_SOURCES`, `types/incident.ts`).
- Also: `root_cause_category` (free text with `<datalist>` suggestions from `lib/rootCauseCategories.ts`, which is a deliberately empty placeholder until the real list arrives; do not invent categories), `deploy_triggered` (nullable boolean, null = unknown), `postmortem_url` (https or empty).
- **Metrics are computed in code, never stored** (`lib/incidentMetrics.ts`): MTTD = detected − impact_start, MTTA = acknowledged − detected, time to mitigate = mitigated − impact_start, time to resolve = resolved − impact_start. Report median, p90 (nearest-rank), mean and n; nulls excluded per metric; cards say "insufficient data" for n < 3. Never label anything plain "MTTR".
- Negative durations are kept in the stats and counted in `negativeCount` so the UI can flag them. Process & Reliability lists every incident with order warnings above the cards; Admins get a "Fix" link to `/admin/incident-management?edit=<id>`, which `IncidentManagementTable` reads with `useSearchParams` (the page wraps it in `<Suspense>`, as Next.js requires) to open the edit modal.
- UI labels: hour totals from `downtimeMinutes` say "Time to Mitigate", from `outageMinutes` say "Time to Resolve". Do not reintroduce "Downtime" / "Outage" / "MTTR" labels.
- **Order checks are warnings, not errors** (`getTimestampOrderWarnings`). Do not move them into Zod: that would make the server reject the save.
- Chart helpers in `lib/incidentUtils.ts`: `incidentYear` / `incidentMonth` / `incidentDateLabel` group by the **browser's local time**, not UTC. `downtimeMinutes` (impact → mitigated) and `outageMinutes` (impact → resolved) return 0 for open or out-of-order incidents so chart totals never go negative.
- The modal's time input is typed text with one-minute precision (`normalizeTypedTime` in `IncidentModal.tsx`). Local date + time convert to ISO with `new Date(y, m, d, h, min).toISOString()`.

## API Routes

| Route | Methods | Notes |
|-------|---------|-------|
| `/api/auth/[...nextauth]` | — | NextAuth handler |
| `/api/incidents` | GET, POST | List all, newest `impact_start` first; POST is Admin only |
| `/api/incidents/[id]` | GET, PUT, DELETE | PUT/DELETE are Admin only |
| `/api/incidents/[id]/acknowledge` | POST | Admin only. Sets `acknowledged_at = now()` once via a single conditional UPDATE (`WHERE acknowledged_at IS NULL`); idempotent, never overwrites |
| `/api/users` | GET | Admin only |
| `/api/users/[id]` | PUT, DELETE | Role update, delete; Admin only; self-delete prevented |
| `/api/betterstack/monitors` | GET | Proxies Better Stack API with pagination |
| `/api/betterstack/history` | GET | Better Stack uptime history |
| `/api/vendor-status` | GET | Aggregates live status from third-party vendor APIs (RSS + Statuspage JSON); no auth required — all sources are public |
| `/api/cdxp-job-status` | GET | Queries etl01/SSISDB via `mssql`; returns job stats, sparklines, running jobs, recent failures |
| `/api/jira/projects` | GET | Fetch Jira projects |
| `/api/jira/weekly` | GET | Weekly Jira report |
| `/api/jira/historical` | GET | Historical Jira issues |

## Monitor Groups (Better Stack)

`lib/monitorGroups.ts` defines 8 named monitor groups with display-name overrides:
- AI Engage Messaging
- AI Lead Response
- Awareness Solutions
- Consumer Data & Experience Platform
- General / Shared Infrastructure
- LotVantage
- Social Media & Reputation Management
- Review Ingestion

Helper exports: `getMonitorDisplayName()`, `normalizeMonitorName()`, `GROUPED_MONITOR_NAMES`.

## Partner Status (Third-Party Vendors)

`lib/status-data.ts` defines monitored vendors in two categories:
- **Infrastructure** — Microsoft Azure, AWS, Twilio, SendGrid, Mailgun, and others
- **Advertising Platforms** — ad network vendors; statuses are manually maintained via `statusMessage` and `currentStatus` fields

`servicesByCategory` groups services for the UI. `getOverallStatus()` derives a single aggregate status (`operational` | `issues` | `outage` | `maintenance`).

The `/api/vendor-status` route fetches live data from each vendor using two strategies:
- **RSS feeds** — parsed with `fast-xml-parser`; recent items with error-level titles are treated as incidents
- **Statuspage JSON API** — fetches `summary.json` from Atlassian Statuspage-based vendors; parses `incidents` and `scheduled_maintenances`

Status types are defined in `types/status.ts` and `types/statuspage-api.ts`.

## Environment Variables

Copy `.env.example` to `.env.local` and fill in:

| Variable | Description |
|----------|-------------|
| `AUTH_SECRET` | 32-byte base64 secret for session signing (`openssl rand -base64 32`) |
| `AUTH_MICROSOFT_ENTRA_ID_ID` | Azure Entra ID client ID |
| `AUTH_MICROSOFT_ENTRA_ID_SECRET` | Azure Entra ID client secret |
| `AUTH_MICROSOFT_ENTRA_ID_TENANT_ID` | Azure Entra ID tenant ID |
| `NEXTAUTH_URL` | App URL (`http://localhost:3000` for dev) |
| `AUTH_TRUST_HOST` | Set `true` when deployed behind a reverse proxy (e.g., Azure Container Apps) |
| `AUTH_ADMIN_EMAILS` | Comma-separated list of emails that receive the Admin role on sign-in |
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXT_PUBLIC_API_BASE_URL` | External backend API base URL (optional) |
| `JIRA_BASE_URL` | Jira instance URL |
| `JIRA_EMAIL` | Atlassian account email |
| `JIRA_API_TOKEN` | Atlassian API token |
| `BETTERSTACK_API_KEY` | Better Stack uptime monitoring API key |
| `LOG_LEVEL` | Pino log level (`trace`/`debug`/`info`/`warn`/`error`) |
| `LOG_TO_FILE` | Enable file logging |

## Deployment

`next.config.ts` uses `output: "standalone"` for Docker. A `Dockerfile`, `docker-compose.dev.yml`, and `deploy.sh` are present for containerized deployment.

## Path Alias

`@/*` maps to the project root (configured in `tsconfig.json`).
