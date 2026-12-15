# Bakery Pro — Staging Launch & External Services Checklist (Phase 12)

> Purpose: Safe checklist to bring up an isolated **Staging** environment before public **Production** launch. Nothing below assumes live external credentials are active until verified.

---

## 1. Pre-Staging Infrastructure & Isolation Checklist

- [ ] Provision isolated **Staging Managed PostgreSQL** database (separate cluster/database from any future production DB).
- [ ] Provision isolated **Staging Redis** instance (Upstash REST or Redis Cloud TLS) dedicated solely to staging rate limits.
- [ ] Provision isolated **Staging S3 / Cloudflare R2 bucket** (`STORAGE_PROVIDER=s3`) or persistent volume mount (`UPLOADS_DIR`).
- [ ] Configure Staging environment secrets strictly with `APP_ENV=staging`, `APP_URL=https://staging.<your-domain>`, and `ALLOW_TEST_SUBSCRIPTION="false"`.
- [ ] Verify staging startup config check passes cleanly:
  ```bash
  npm run env:check -- --env-mode staging
  ```
- [ ] Confirm **zero real customer records** exist in Staging unless explicitly authorized and anonymized. Seed only synthetic bakery test tenants (e.g., `Maison Dorée Patisserie` / staging QA shops).
- [ ] Run schema sync & database setup:
  ```bash
  npx prisma generate --schema=prisma/schema.postgres.prisma
  npx prisma migrate deploy --schema=prisma/schema.postgres.prisma
  ```
- [ ] Verify `GET https://staging.<your-domain>/api/health` returns `status: "ok"`, `environment: "staging"`, `database.engine: "postgresql"`, `database.status: "CONNECTED"`, and `redis.status: "CONNECTED"`.

---

## 2. Payment & Webhook Safety Checklist

- [x] **Code Verified**: Razorpay checkout signature (`order_id|payment_id`) & webhook HMAC (`x-razorpay-signature`) verified via `crypto.timingSafeEqual`.
- [x] **Code Verified**: Stripe webhook HMAC verified cleanly (`stripe-signature`).
- [x] **Code Verified**: `SaasWebhookEvent` deduplication rejects duplicate webhook retries idempotently.
- [x] **Code Verified**: Subscription activation executes atomically inside `prisma.$transaction` only after verified payment; 3-day trial (`trialUsed`), grace period, and `PENDING_PAYMENT` restrictions stay enforced.
- [x] **Code Verified**: SaaS membership plans (`3-day free trial`, `1 month`, `3 months`, `6 months`, `12 months`) & Super Admin pricing stay strictly isolated from bakery customer POS/order payments (`Payment` & `InvoicePayment`).
- [ ] **Owner Action (Staging)**: Configure **Razorpay Test Keys ONLY** (`RAZORPAY_KEY_ID="rzp_test_..."`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`). (`envValidation.ts` explicitly rejects `rzp_live_*` in `APP_ENV=staging`!)
- [ ] **Owner Action (Staging)**: Register staging webhook URL in Razorpay Sandbox Dashboard -> `https://staging.<your-domain>/api/webhooks/razorpay` (events: `payment.captured`, `order.paid`, `subscription.charged`, `payment.failed`, `refund.processed`).
- [ ] **Owner Action (Production Only)**: Only after full Staging QA sign-off and explicit launch approval, configure `rzp_live_*` keys on Production and execute a ₹1 live test + refund verification.

---

## 3. Meta (WhatsApp & Instagram) + AI Provider External Setup Checklist

- [x] **Code Verified**: Tenant API keys (`aiApiKeyEnc`, WhatsApp & Instagram tokens) encrypted at rest with AES-256-GCM; webhooks validate `WHATSAPP_VERIFY_TOKEN`, `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`, and `x-hub-signature-256`; failed AI requests return provider errors honestly without fabricating replies.
- [ ] **WhatsApp Cloud API (Owner External Setup)**:
  - Create/verify Meta Business Portfolio & App (`WhatsApp` product enabled).
  - Configure `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `META_WHATSAPP_CONFIG_ID` (and Coexistence ID if using QR coexistence).
  - Register HTTPS webhook `https://<domain>/api/webhooks/whatsapp` with test/sandbox Meta phone numbers first (never message real bakery customers during staging QA).
- [ ] **Instagram Professional Integration (Owner External Setup)**:
  - Complete Meta App Review permissions (`instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`).
  - Set OAuth Redirect URI (`https://<domain>/api/instagram/oauth/callback`) and `INSTAGRAM_WEBHOOK_VERIFY_TOKEN` -> `https://<domain>/api/webhooks/instagram`.
- [ ] **Own AI Provider (Owner External Setup)**:
  - Add a funded API key for at least one provider (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, or `ANTHROPIC_API_KEY`) or configure a tenant BYOK key via **Dashboard -> Manage Assistant** and click **Test Connection**.
