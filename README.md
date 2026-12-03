# App Support Portal

An internal support portal for monitoring application uptime, tracking incidents, and reviewing weekly bug reports. Built with Next.js App Router, authenticated via Microsoft Entra ID, and backed by PostgreSQL.

## Features

- **Home — Internal Status Dashboard** — Live Better Stack uptime monitoring across 8 product groups with 7-day history grid, auto-refreshes every 60 seconds
- **Partner Status** — Live third-party vendor status for infrastructure (Azure, AWS, Twilio, SendGrid, Mailgun) and advertising platforms; pulls from vendor RSS feeds and Statuspage APIs, auto-refreshes every 5 minutes
- **Incident Tracking** — System of record for incidents: lifecycle timestamps (impact start → detected → acknowledged → engaged → mitigated → resolved), classification (audience, impact, detection method, root cause, recurrence), MTTD / MTTA / time to engage / time to mitigate / time to resolve metrics, and full CRUD with Admin/Viewer role enforcement
- **Weekly Bug Report** — Jira-integrated bug report view with metrics and filtering
- **User Management** — Admin-only user role assignment and account management

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL database
- Microsoft Entra ID app registration
- Better Stack account and API key
- Jira account and API token

### Setup

1. Install dependencies:

```bash
npm install
```

2. Copy the environment template and fill in values:

```bash
cp .env.example .env.local
```

3. Run database migrations and seed sample data (7 fake `[SAMPLE]` incidents). For local Postgres, `docker compose -f docker-compose.dev.yml up -d` starts one that matches the example `DATABASE_URL`:

```bash
npm run db:migrate
npm run db:seed
```

4. Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Environment Variables

| Variable | Description |
|----------|-------------|
| `AUTH_SECRET` | 32-byte base64 secret (`openssl rand -base64 32`) |
| `AUTH_MICROSOFT_ENTRA_ID_ID` | Azure Entra ID client ID |
| `AUTH_MICROSOFT_ENTRA_ID_SECRET` | Azure Entra ID client secret |
| `AUTH_MICROSOFT_ENTRA_ID_TENANT_ID` | Azure Entra ID tenant ID |
| `NEXTAUTH_URL` | App URL (`http://localhost:3000` for dev) |
| `AUTH_TRUST_HOST` | `true` when behind a reverse proxy |
| `AUTH_ADMIN_EMAILS` | Comma-separated emails that receive the Admin role |
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXT_PUBLIC_API_BASE_URL` | External backend API base URL (optional) |
| `JIRA_BASE_URL` | Jira instance URL |
| `JIRA_EMAIL` | Atlassian account email |
| `JIRA_API_TOKEN` | Atlassian API token |
| `BETTERSTACK_API_KEY` | Better Stack uptime monitoring API key |
| `LOG_LEVEL` | Pino log level (`info` recommended for production) |
| `LOG_TO_FILE` | Enable file logging to `logs/` |

> The Partner Status page requires no additional credentials — it fetches from public vendor RSS feeds and Statuspage APIs.

## Scripts

```bash
npm run dev          # Start development server (localhost:3000)
npm run build        # Production build
npm run start        # Start production server
npm run lint         # Run ESLint
npm test             # Run unit tests (Vitest)
npm run db:generate  # Generate Drizzle schema migrations (interactive: run in your own terminal)
npm run db:migrate   # Run pending database migrations
npm run db:studio    # Launch Drizzle Studio (database browser)
npm run db:seed      # Insert 7 fake [SAMPLE] incidents (lib/incidentData.ts)
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) |
| Auth | NextAuth v5 + Microsoft Entra ID |
| Database | PostgreSQL + Drizzle ORM |
| Data fetching | TanStack React Query |
| State | Zustand |
| UI | shadcn/ui (Radix UI) + Tailwind CSS v4 |
| Validation | Zod |
| Logging | Pino |
| XML parsing | fast-xml-parser (vendor RSS feeds) |
| Tests | Vitest |

## Incident Data Model and Metrics

The full design is in [docs/incident-schema-v2-plan.md](docs/incident-schema-v2-plan.md).

### Timestamps

Six lifecycle timestamps, stored as `timestamptz` (UTC). The form takes them in the viewer's local time.

| Field | Meaning |
|---|---|
| `impact_start` | When users were first affected, or when the degradation began for no-impact incidents. Required. Often an estimate |
| `detected_at` | First signal reached a human or system that triggered response (alert fired, or someone reported it) |
| `acknowledged_at` | A human saw the signal and took ownership (can be from a phone). Manual by nature |
| `engaged_at` | A human actually began validating and responding (roughly when the Pre-NOC/NOC channel opens) |
| `mitigated_at` | User impact ended (rollback, failover, restart) |
| `resolved_at` | Cause fixed and incident closed |

- A null timestamp means the incident is still open or the value is unknown.
- Acknowledged and engaged are deliberately separate: someone can acknowledge at 11:15 from a phone and only engage at 12:00. The gap shows the cost of having no on-call coverage.
- Every timestamp has a **source**: `manual`, `betterstack`, `datadog` or `estimated` (default `manual`).
- The **Acknowledge now** and **Start response** buttons stamp `acknowledged_at` / `engaged_at` once and never overwrite them.

### Classification

| Field | Values |
|---|---|
| `audience` | `internal`, `external`, `both`: who the affected service serves. Always filled |
| `impact_level` | `none`, `degraded`, `outage`: whether users felt it. `none` incidents still count in the metrics |
| `detection_method` | `datadog`, `betterstack`, `internal_tooling`, `internal_team_member`, `client_report`, `partner_report` (plus free-text `detection_detail`) |
| `cause` | The specific root cause ("Disk space", "DNS"). Free text; the form suggests causes already in use |
| `root_cause_category` | See the table below. Defaults to `unknown` |
| `vendor` | Third party involved, as cause or trigger |
| `das_caused` | Internally caused |
| `deploy_triggered` | Yes / No / Unknown. True only for a release or deploy |
| `recurring` | The **same underlying root cause** caused an earlier incident. Same symptom with a different cause is not recurring |
| `related_incident_id` | Optional link to that earlier incident (it must have started earlier). Only allowed when `recurring` is checked |
| `postmortem_url` | https only |

"Alerted" is not stored: an incident counts as alerted when its detection method is Datadog, Better Stack or internal tooling.

**Root-cause categories** (`lib/rootCauseCategories.ts`). The category is the cause the team could act on: if a vendor event led us to change settings and that change caused the incident, the category is `change` and `vendor` records the vendor.

| Value | Label | Covers |
|---|---|---|
| `change` | Change | Code deploys, config changes, IaC/Terraform changes, DNS changes, new requirements we introduced |
| `credentials_expiration` | Credentials & Expiration | Expired secrets, keys, licenses, certificates, passwords |
| `infrastructure` | Infrastructure / Server | Server or host faults not caused by a change or capacity |
| `capacity` | Capacity | Disk, memory, CPU, connection or quota exhaustion (saturation) |
| `data` | Data / Database | Database faults, data pipeline problems |
| `vendor` | Third-party / Vendor | Cloud provider outages, partner and vendor failures outside our control |
| `unknown` | Unknown / Under investigation | Root cause not yet determined (the default) |

### Metrics

Always computed in code (`lib/incidentMetrics.ts`), never stored:

| Metric | Calculation |
|---|---|
| MTTD | `detected_at - impact_start` |
| MTTA | `acknowledged_at - detected_at` |
| Time to engage | `engaged_at - acknowledged_at` |
| Time to mitigate | `mitigated_at - impact_start` |
| Time to resolve | `resolved_at - impact_start` |

- The Process & Reliability tab shows median, p90, mean and n for each. An incident counts toward a metric once it has both timestamps that metric uses, so n can differ per metric. A metric needs n ≥ 3 to show.
- p90 uses the nearest-rank method. With fewer than 10 incidents it equals the largest value.
- Nothing is labeled plain "MTTR", because the name is ambiguous.
- Timestamp order checks (detected ≥ impact start, acknowledged ≥ detected, engaged ≥ acknowledged, mitigated ≥ impact start, resolved ≥ mitigated) are **warnings only**: the form shows them but still saves. Out-of-order incidents stay in the metrics, are flagged on the cards, and are listed above them; Admins get a **Fix →** link that opens the incident's edit modal.
- Hour totals in the charts and tables are labeled "Time to Mitigate" (impact start → mitigated) or "Time to Resolve" (impact start → resolved).

### Reporting time zone

All reporting (month and year grouping, range boundaries, "today", YTD) uses **America/Phoenix**, defined once in `lib/reportingTimezone.ts`, whatever the viewer's browser time zone is. An incident at 6:30 PM Phoenix on Jan 31 counts in January everywhere. Date ranges (last 3 / 6 / 12 months, YTD, custom, and the previous equal-length period) come from `lib/dateRanges.ts`.

## Roles

Users are assigned a role on first sign-in:
- **Admin** — Full CRUD access to incidents and users. Emails listed in `AUTH_ADMIN_EMAILS` are bootstrapped as admins.
- **Viewer** — Read-only access.

The role is saved in the `users` table the first time someone signs in, and from then on the stored role wins. Adding an email to `AUTH_ADMIN_EMAILS` later does not promote an existing user: change the role on the User Management page (or in the database), then sign out and back in, since the role is cached in the session token.

## Deployment

The app is containerized for deployment. A `Dockerfile`, `docker-compose.dev.yml`, and `deploy.sh` are included. `next.config.ts` uses `output: "standalone"`.

Set `AUTH_TRUST_HOST=true` when deploying behind a reverse proxy (e.g., Azure Container Apps).
