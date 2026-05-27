# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```bash
npm run dev       # Start development server (localhost:3000)
npm run build     # Production build
npm run start     # Start production server
npm run lint      # Run ESLint
npm run db:generate  # Generate Drizzle schema migrations
npm run db:migrate   # Run pending database migrations
npm run db:studio    # Launch Drizzle Studio UI
npm run db:seed      # Seed database with initial incident data
```

No test framework is configured in this project.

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
| `/incident-tracking` | Incident list with filtering; Admin sees Add/Edit/Delete, Viewer is read-only |
| `/weekly-bug-report` | Weekly bug report view with Jira integration |
| `/cdxp-job-status` | CDXP SSIS job health dashboard — queries etl01/SSISDB via `mssql`, shows per-job cards with sparklines, running jobs, and recent failures; auto-refreshes every 5 min |
| `/admin/users` | User management: role change, delete (Admin only) |
| `/admin/incident-management` | Full incident CRUD table (Admin only) |

**Authentication** uses NextAuth v5 (beta) with Microsoft Entra ID. The `auth()` server function gates protected layouts. The JWT callback in `lib/auth.ts` upserts the user into the database on sign-in and assigns Admin/Viewer roles — users in `AUTH_ADMIN_EMAILS` (comma-separated env var) get the Admin role; all others get Viewer. Role is stored in the JWT token and `session.user.role`.

**Database** uses PostgreSQL with Drizzle ORM. Schema is in `db/schema.ts` (incidents + users tables). Connection singleton is in `db/index.ts`. Config is in `drizzle.config.ts`. Seed script at `db/seed.ts` seeds 62 incidents from `lib/incidentData.ts`. DB helper functions are in `lib/incidentDb.ts`.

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

## API Routes

| Route | Methods | Notes |
|-------|---------|-------|
| `/api/auth/[...nextauth]` | — | NextAuth handler |
| `/api/incidents` | GET, POST | List all; POST is Admin only |
| `/api/incidents/[id]` | GET, PUT, DELETE | PUT/DELETE are Admin only |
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
