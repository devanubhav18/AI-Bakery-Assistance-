# Meta Developer Setup & Permissions Guide — Instagram Professional Integration

AI Bakery Assistant Pro integrates with **Instagram Professional (Business & Creator)** accounts using official Meta APIs and per-tenant OAuth authorization. No simulated tokens or fake messages are ever generated when credentials are missing or expired.

---

## 1. Environment Variables (`.env`)

Configure server-side credentials in `.env` (never expose with `NEXT_PUBLIC_`):

```env
APP_URL=http://localhost:3000

# Option A (Recommended): Instagram API with Instagram Login (graph.instagram.com)
META_INSTAGRAM_APP_ID="your-instagram-app-id"
META_INSTAGRAM_APP_SECRET="your-instagram-app-secret"

# Option B (Alternative Page-Linked Flow): Facebook Login for Business (graph.facebook.com)
META_APP_ID="your-meta-app-id"
META_APP_SECRET="your-meta-app-secret"

# Meta Webhook Verification Token
INSTAGRAM_WEBHOOK_VERIFY_TOKEN="your-random-webhook-verify-token"
META_GRAPH_API_VERSION="v21.0"
```

---

## 2. Meta App Dashboard Setup Steps

1. Open [Meta for Developers](https://developers.facebook.com/apps/) and create a **Business** app (or open your existing app).
2. Under **Add Product**, add **Instagram** (for direct Instagram API with Instagram Login) and/or **Messenger -> Instagram Settings** (for Facebook Page-linked Instagram).
3. Configure **Valid OAuth Redirect URIs**:
   - `{APP_URL}/api/instagram/oauth/callback` (for example `https://yourdomain.com/api/instagram/oauth/callback` or `http://localhost:3000/api/instagram/oauth/callback` during development).
4. Configure **Webhooks -> Instagram**:
   - **Callback URL:** `{APP_URL}/api/webhooks/instagram`
   - **Verify Token:** Same value as `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`
   - **Subscribed Webhook Fields:** `messages`, `comments`, `messaging_postbacks`
   - Meta signs webhook requests with `X-Hub-Signature-256` using `META_INSTAGRAM_APP_SECRET` (or `META_APP_SECRET`).

---

## 3. Required Permissions / Scopes

### Option A: Instagram API with Instagram Login (`graph.instagram.com`)
*Works directly with Instagram Professional accounts without requiring a linked Facebook Page:*
- `instagram_business_basic` — Required base scope to read the Instagram Professional ID, username, account type, and profile metadata.
- `instagram_business_manage_messages` — Required scope to list Instagram DM threads, receive inbound webhook messages, send replies (`POST /v21.0/me/messages`), and send Private Replies to comments.
- `instagram_business_manage_comments` — Required scope to read post comments and publish public comment replies.

### Option B: Facebook Login for Business (`graph.facebook.com`)
*For businesses managing Instagram via a linked Facebook Page:*
- `instagram_basic`
- `instagram_manage_messages`
- `instagram_manage_comments`
- `pages_show_list`
- `pages_manage_metadata`
- `pages_read_engagement`

---

## 4. Meta Operational Rules & App Review

- **Professional Account Required:** Personal Instagram accounts cannot use Meta Messaging APIs. Owners must switch their Instagram profile to **Business** or **Creator** in Instagram settings.
- **24-Hour Messaging Window & Human Agent Tag:** Meta enforces a strict **24-hour customer reply window** from the customer's last inbound DM. Automated AI replies are blocked outside 24 hours; human staff support replies may optionally use `messaging_type: "MESSAGE_TAG"` (`tag: "HUMAN_AGENT"`) within **7 days**.
- **Comment Private Replies:** Meta permits **strictly 1 Private Reply DM per comment ID** within **7 days** of the comment timestamp.
- **60-Day Long-Lived Tokens:** OAuth exchanges short-lived authorization codes for 60-day long-lived tokens stored encrypted (`AES-256-GCM`) per bakery tenant and refreshable via `POST /api/instagram/refresh`. Expired (`code 190`) or revoked tokens surface an explicit `TOKEN_EXPIRED` prompt to re-authorize.
- **Development Mode vs. App Review:** While the Meta App is in **Development Mode**, only users/accounts listed under **App Roles (Admin / Developer / Tester)** can authorize and receive/send messages. Before opening to public customers, submit `instagram_business_basic`, `instagram_business_manage_messages`, and `instagram_business_manage_comments` (or Facebook equivalents) for **Meta App Review (Advanced Access)**.
