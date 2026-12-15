# AI Bakery Assistant Pro — Production Infrastructure & Deployment Guide (Phase 12)

---

## 1. Environment Separation Matrix

Maintain strict isolation between all four runtime modes (`APP_ENV`):

| Setting | Development (`APP_ENV=development`) | Test (`APP_ENV=test`) | Staging (`APP_ENV=staging`) | Production (`APP_ENV=production`) |
| --- | --- | --- | --- | --- |
| **Database** | Local SQLite (`file:./dev.db`) | SQLite or isolated test DB | Dedicated Staging **PostgreSQL** (`postgresql://...?sslmode=require`) | Dedicated Production **PostgreSQL** (`postgresql://...?sslmode=require`) |
| **Redis Rate Limit** | Memory fallback allowed | Memory / Mocked in tests | Staging Redis (recommended) | **Required** Distributed Redis (Upstash REST or `rediss://`); fails closed if unavailable |
| **APP_URL** | `http://localhost:3000` | `http://127.0.0.1:...` | `https://staging.your-domain.com` | `https://app.your-domain.com` |
| **AUTH_SECRET** | Local dev fallback | Local test key | Dedicated 32+ char secret | Unique 32+ char secret (`openssl rand -hex 32`) |
| **ALLOW_TEST_SUBSCRIPTION** | Optional (`true`/`false`) | `true` only in local QA suites | **`false` (enforced)** | **`false` (enforced)** |
| **Payment Keys** | Unset or test keys | Unset | **Sandbox only (`rzp_test_*` / `sk_test_*`)** | **Live keys only (`rzp_live_*`)** after owner approval |
| **Storage (`STORAGE_PROVIDER`)** | `local` (`public/uploads`) | `local` | `s3` (staging bucket) or persistent volume | **`s3` (S3/R2)** recommended or persistent volume (`UPLOADS_DIR`) |

Never share `AUTH_SECRET`, `BACKUP_ENCRYPTION_KEY`, PostgreSQL databases, Redis instances, S3 buckets, or webhook secrets across environments.

---

## 2. Hosting Compatibility & Architecture Recommendations

The codebase uses Next.js 16 App Router (`serverExternalPackages: ["@prisma/client"]`), Node crypto/TLS (`node:crypto`, `node:net`, `node:tls` for Redis TCP & webhook HMAC verification), file uploads, and Prisma ORM.

### Compatible & Recommended Hosting Models (Provider-Neutral)
1. **Container / Node.js Service (Recommended)** — Railway, Render, Fly.io, DigitalOcean App Platform, AWS ECS/Fargate, or Docker Compose behind Nginx/Caddy:
   - Uses `Dockerfile` (`node:22-alpine`, non-root user `nextjs`, `NEXT_OUTPUT_STANDALONE=true`, `HEALTHCHECK /api/health`).
   - Pair with Managed PostgreSQL (Neon, Supabase, AWS RDS, Railway Postgres, Crunchy Bridge) + Managed Redis (Upstash REST or Redis Cloud TLS) + S3/R2 Object Storage (`STORAGE_PROVIDER=s3`).
2. **Single-Host VPS (Ubuntu + Docker or Systemd + Caddy/Nginx TLS)**:
   - Run container or `npm run build && npm start` behind TLS reverse proxy; mount persistent volumes for `/app/public/uploads` (or set `UPLOADS_DIR`) and `/app/backups`.
3. **Serverless Platforms (Vercel / Cloud Run)**:
   - Only compatible when configured with Managed PostgreSQL + `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (HTTP-based) + `STORAGE_PROVIDER=s3` (required because serverless filesystems are read-only/ephemeral).

### Build & Start Commands
- **Local / Node PaaS**:
  - Build (PostgreSQL): `npx prisma generate --schema=prisma/schema.postgres.prisma && npm run build`
  - Pre-start migration: `npx prisma migrate deploy --schema=prisma/schema.postgres.prisma`
  - Start: `npm start` (or `node server.js` in Docker standalone image)
- **Pre-flight Config Check**:
  - Staging check: `npm run env:check -- --env-mode staging`
  - Production check: `npm run env:check -- --env-mode production`

---

## 3. Environment Variables Reference

See `.env.example` for safe placeholder templates:
- **Core**: `APP_ENV`, `APP_URL`, `DATABASE_URL`, `AUTH_SECRET`, `ALLOW_TEST_SUBSCRIPTION`, `STRICT_ENV_VALIDATION`
- **Redis**: `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, OR `REDIS_URL` (`rediss://...`), `REQUIRE_DISTRIBUTED_REDIS`
- **Object Storage**: `STORAGE_PROVIDER` (`local` | `s3`), `UPLOADS_DIR`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`
- **Payments (Server-Side Only)**: `PAYMENT_PROVIDER`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`
- **Meta & Webhooks**: `WHATSAPP_API_BASE_URL`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `META_WHATSAPP_CONFIG_ID`, `META_WHATSAPP_COEXISTENCE_CONFIG_ID`, `META_INSTAGRAM_APP_ID`, `META_INSTAGRAM_APP_SECRET`, `META_APP_ID`, `META_APP_SECRET`, `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_API_VERSION`
- **AI Providers**: `AI_PROVIDER`, `AI_MODEL`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`, `CUSTOM_AI_ENDPOINT`, `CUSTOM_AI_API_KEY`, `SELF_HOSTED_AI_ENDPOINT`, `SELF_HOSTED_AI_API_KEY`
- **Backups & Legal**: `BACKUP_ENCRYPTION_KEY`, `BACKUP_RETENTION_COUNT`, `SAAS_COMPANY_NAME`, `SAAS_COMPANY_GSTIN`, `SUPPORT_EMAIL`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`

---

## 4. Database Migration Plan (SQLite -> Managed PostgreSQL)

All 52 models in `prisma/schema.prisma` use cross-database scalar types, tenant-scoped `shopId` foreign keys/indexes, and transactional `prisma.$transaction` blocks (`src/app/api/billing/route.ts`, `src/lib/membership.ts`, `src/app/api/auth/register-shop/route.ts`). No destructive changes are run automatically.

### Safe Step-by-Step Procedure
1. **Verify Schema Parity Before Switching**:
   `npm run db:check:pg`
2. **Create Local Backup & Export SQLite Snapshot**:
   ```bash
   npm run db:backup
   npm run db:export -- backups/sqlite_export.json
   ```
3. **Provision Target Managed PostgreSQL (Staging first, never Production without verified Staging!)**:
   Create an empty database with SSL enabled (`?schema=public&sslmode=require`).
4. **Generate PostgreSQL Prisma Client & Push/Migrate Schema**:
   ```bash
   export DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/bakery_staging?schema=public&sslmode=require"
   npx prisma generate --schema=prisma/schema.postgres.prisma
   npx prisma db push --schema=prisma/schema.postgres.prisma
   ```
   *(Before creating repeatable `prisma/migrations/` for production, initialize baseline migrations via `npx prisma migrate dev --name init_postgres --schema=prisma/schema.postgres.prisma` on an empty staging database, commit the migration SQL, and use `npx prisma migrate deploy --schema=prisma/schema.postgres.prisma` thereafter.)*
5. **Dry-Run & Import Data Preserving All Tenants & Relations**:
   ```bash
   npm run db:import -- backups/sqlite_export.json --dry-run
   npm run db:import -- backups/sqlite_export.json
   ```
6. **Verify 100% Row-Count & Tenant Parity**:
   ```bash
   npm run db:verify-parity -- --export-file backups/sqlite_export.json
   ```
7. **Rollback Plan**:
   - Local SQLite (`prisma/dev.db`) is never modified or deleted during export.
   - If PostgreSQL import fails mid-way, Prisma wraps the entire import in a single atomic `$transaction`, rolling back cleanly.
   - For post-launch schema rollback: pause ingress/traffic, restore pre-migration PostgreSQL snapshot / PITR point, redeploy previous application container tag, verify `GET /api/health`, then resume traffic.

---

## 5. Health Checks, Monitoring & Incident Investigation

- **`GET /api/health`** returns `x-request-id`, `environment`, `database` (`status`, `engine`, `latencyMs`), `redis` (`status`, `provider`, `configured`, `required`, `latencyMs`), `storage` (`provider`, `configured`), `configValidation` (`valid`, `errorCount`, `warningCount`), sanitized integration boolean flags, and 24h error/backup counts. Returns **HTTP `503`** if PostgreSQL fails or if strict production Redis is required and unreachable. Never exposes passwords, keys, hostnames, connection strings, or PII.
- **Structured Logging (`src/lib/logger.ts`)**:
  - Outputs JSON lines to stdout/stderr (`ts`, `env`, `level`, `category`, `requestId`, `errorId`, `shopId`, `summary`) and stores redacted audit records in `SystemMonitorEvent`.
  - Automatically redacts tokens, Bearer headers, `postgres://`/`redis://` URLs, `sk_*`/`rzp_*`/`AIza*` keys, and sensitive object fields.
- **Incident Investigation Workflow**:
  1. Collect `requestId` / `errorId` from HTTP response header `x-request-id` or JSON error body.
  2. Filter container logs for `"requestId":"req_..."` or `"errorId":"err_..."`.
  3. Inspect `GET /api/health` for `database.status`, `redis.status`, and `configValidation`.
  4. Review Super Admin Console -> Security & System Health (`GET /api/saas/system`) for `SystemMonitorEvent` alerts (`API`, `PAYMENT`, `WEBHOOK`, `BACKUP`, `AUTH`, `AI`, `DB`).

---

## 6. Backup & Recovery Runbook

### Managed PostgreSQL (Staging & Production)
- **Automated Backups**: Enable daily automated snapshots + continuous Write-Ahead Log archiving (PITR) on your managed PostgreSQL provider.
- **Retention**: Recommend minimum **7–14 days daily snapshots** for Staging and **30–35 days daily snapshots + PITR** (plus 90-day monthly archive) for Production.
- **On-Demand Logical Backup**:
  ```bash
  DATABASE_URL="postgresql://..." npm run db:backup
  ```
- **Recovery & Verification Checklist**:
  1. Restore dump or PITR snapshot into an **isolated temporary database** (never directly over live production).
  2. Run `pg_restore --clean --if-exists --dbname="<TEMP_PG_URL>" backups/<dump>.dump`.
  3. Run `DATABASE_URL="<TEMP_PG_URL>" npm run db:verify-parity -- --export-file <manifest.json>` and spot-check `Shop`, `Order`, `Invoice`, `MembershipTransaction` counts.
  4. Only after verified pass, promote restored DB or update connection secret cleanly during maintenance window and check `GET /api/health`.

### Local SQLite Backup & Verification
- Create snapshot: `npm run db:backup` or Super Admin Console -> **Create Database Backup Now**.
- Isolated verify: Super Admin Console -> **Verify Restore** (verifies SHA-256 checksum, decrypts `.db.enc` with `BACKUP_ENCRYPTION_KEY`, runs `PRAGMA integrity_check` in a temp file, deletes temp file).

---

## 7. Security Audit & Dependency Remediation Plan

- **Runtime Protections Verified**: HMAC-signed `HttpOnly; SameSite=Lax` sessions with `tokenVersion` revocation, timing-safe webhook signatures, strict tenant `shopId` scoping, owner-only custom cake quotation pricing, sliding-window rate limits, CSP/HSTS/X-Frame-Options headers, magic-byte file upload validation, and AES-256-GCM secret encryption.
- **Prisma Advisory Tracking (`npm audit` High: 4)**:
  - Advisories: `@prisma/config`, `deepmerge-ts` (GHSA stack exhaustion), `effect` (ReDoS), `prisma` CLI `6.13.0–7.10.0`. Fixed upstream only in **major `prisma@7.10.1`**.
  - Assessment: Affects build/CLI tooling (`@prisma/config` / `prisma` CLI), not unauthenticated runtime Next.js API routes.
  - Remediation Policy: **Do not jump blindly to Prisma 7 in production**. Schedule a dedicated Staging branch test for `prisma@7` migration compatibility (`schema.prisma` breaking changes check, adapter review, full regression suite) before any major version upgrade.

---

## 8. CI/CD Release & Approval Process

Implemented in `.github/workflows/ci-release.yml`:
1. Install dependencies (`npm ci`)
2. Validate both SQLite & PostgreSQL Prisma schemas (`npx prisma validate`, `npm run db:check:pg`)
3. Run TypeScript (`npx tsc --noEmit`)
4. Run ESLint (`npm run lint`)
5. Run automated unit tests (`npm test`)
6. Build production Next.js bundle (`npm run build`)
7. Validate PostgreSQL client generation & migration pre-checks
8. Require manual maintainer approval on `staging` GitHub Environment — **never automatically deploying to production**.
