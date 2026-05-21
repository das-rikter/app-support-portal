# App Support Portal

An internal support portal for monitoring application uptime, tracking incidents, and reviewing weekly bug reports. Built with Next.js App Router, authenticated via Microsoft Entra ID, and backed by PostgreSQL.

## Features

- **Home — Internal Status Dashboard** — Live Better Stack uptime monitoring across 8 product groups with 7-day history grid, auto-refreshes every 60 seconds
- **Partner Status** — Live third-party vendor status for infrastructure (Azure, AWS, Twilio, SendGrid, Mailgun) and advertising platforms; pulls from vendor RSS feeds and Statuspage APIs, auto-refreshes every 5 minutes
- **Incident Tracking** — Full CRUD incident management with Admin/Viewer role enforcement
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

3. Run database migrations and seed initial data:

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
npm run db:generate  # Generate Drizzle schema migrations
npm run db:migrate   # Run pending database migrations
npm run db:studio    # Launch Drizzle Studio (database browser)
npm run db:seed      # Seed database with initial incident data (62 incidents)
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

## Roles

Users are assigned a role on first sign-in:
- **Admin** — Full CRUD access to incidents and users. Emails listed in `AUTH_ADMIN_EMAILS` are bootstrapped as admins.
- **Viewer** — Read-only access.

## Deployment

The app is containerized for deployment. A `Dockerfile`, `docker-compose.dev.yml`, and `deploy.sh` are included. `next.config.ts` uses `output: "standalone"`.

Set `AUTH_TRUST_HOST=true` when deploying behind a reverse proxy (e.g., Azure Container Apps).
