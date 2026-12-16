# CostWarden SaaS: renewal & silent price-hike monitor

Users forward billing emails to `{token}@bills.costwarden.com`. CostWarden extracts the
vendor, amount, cycle and renewal date with an LLM, **discards the email body**, and alerts
by Slack/email 14 and 3 days before renewals and when a vendor raises a price by ≥ 15%.
No bank or card linking.

```
saas/
  wrangler.toml          Worker config: D1 binding DB, cron "0 0 * * *", route costwarden.com/api/*
  migrations/0001_init.sql
  src/worker.ts          fetch (Hono API) + email (Email Routing) + scheduled (cron) handlers
  src/app.ts             Hono app, CSRF, error handling
  src/routes/            auth (magic link), api (dashboard), stripe-webhook, session cookie
  src/services/          ingest (email → LLM → D1 → alerts), reminders (cron), users
  src/lib/               pure logic: pricing, gmail, renewals, dates, extract, kpis, stripe, templates
  test/                  Vitest unit tests
  web/                   Astro + React + Tailwind site for Cloudflare Pages
    src/pages/index.astro      landing page + loss calculator + pricing
    src/pages/app/index.astro  dashboard (React island)
```

## How it fits together

- **One hostname.** Pages serves `costwarden.com`. The Worker is mounted on the route
  `costwarden.com/api/*`, so the session cookie is first-party and no CORS is needed.
- **Email.** Cloudflare Email Routing on the `bills.costwarden.com` subdomain, with a catch-all
  rule set to *Send to Worker → costwarden-api*. Unknown addresses are rejected.
  Gmail's forwarding-confirmation email is detected and relayed to the user's own inbox.
  Everything else goes through the LLM; non-billing mail is dropped.
- **Privacy.** Only subject, sender and a cleaned, truncated (12k chars) text body are sent to
  the LLM. The body is never written to D1 or logs. Only the extracted fields are stored.
- **Price hikes.** Compared per vendor, like-for-like only (same currency and same monthly/yearly
  cycle). ≥ 15% sends an alert immediately and marks `invoice_logs.alert_sent`.
- **Reminders.** The daily cron at 00:00 UTC finds active subscriptions renewing exactly 14 or 3
  days out and sends one digest per user. Monthly plans get only the 3-day reminder, so they
  don't produce noise 12 times a year (`shouldSendReminder` in `src/lib/renewals.ts`).
  Renewal dates that pass with no new invoice roll forward by one cycle.
- **Auth.** Passwordless magic link (Resend), single-use and valid 15 minutes. The link opens a
  one-button page so mail scanners that prefetch URLs can't use it up. Sessions use an HttpOnly,
  SameSite=Lax cookie HMAC-signed with `SESSION_SECRET`; D1 stores only SHA-256 hashes.
- **Billing.** Signup starts a 14-day trial with no card. Stripe Checkout (subscription mode)
  keeps the remaining trial via `trial_end`; the webhook syncs `subscription_status`.
  Without an active plan or trial, forwarded emails are accepted but not processed
  (Gmail confirmations are still relayed).

### Additions beyond the original schema
- `magic_links` table: needed for single-use, expiring sign-in tokens.
- `subscriptions.vendor_key` + `UNIQUE(user_id, vendor_key)`: normalized vendor name, so
  "Vercel Inc." and "Vercel" match.
- The extraction schema also asks for `invoice_date`, so imported old invoices are dated correctly.

## Local development

```bash
cd saas
npm install
cp .dev.vars.example .dev.vars            # fill in SESSION_SECRET and LLM_API_KEY at minimum
npm run db:migrate:local
npm run dev:api                           # Worker on :8787 (add --test-scheduled to trigger cron)
npm run dev:web                           # Astro on :4321, proxies /api to :8787
```

Without `RESEND_API_KEY`, emails (magic links and alerts) are printed to the wrangler console.
Local triggers:

```bash
# deliver an email to the email() handler
curl -X POST "localhost:8787/cdn-cgi/handler/email?from=billing@vercel.com&to=<token>@bills.costwarden.com" --data-binary @receipt.eml
# run the cron (needs `wrangler dev --test-scheduled`)
curl "localhost:8787/cdn-cgi/handler/scheduled?cron=0+0+*+*+*"
```

```bash
npm test          # Vitest: price-hike threshold, Gmail confirmation detection, 14/3-day cron matching, …
npm run typecheck # tsc (Worker) + astro check (site)
```

## Deploy (one-time setup)

1. `npx wrangler d1 create costwarden` and paste the `database_id` into `wrangler.toml`.
   Then run `npm run db:migrate:remote`.
2. Secrets: `npx wrangler secret put` for each of `SESSION_SECRET`, `LLM_API_KEY`, `RESEND_API_KEY`,
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`.
   Check `LLM_API_URL`, `LLM_MODEL` and `MAIL_FROM` in `[vars]`.
3. `npm run deploy:api` deploys the Worker, its `/api/*` route and the cron.
4. Pages: point the Pages project at this repo with root directory `saas`,
   build command `npm run build` and output `web/dist`. Or run `npm run deploy:web`.
   **This replaces the Phase 0 static site at `/`.**
5. Email Routing: enable it on the zone, add the subdomain `bills.costwarden.com`, and create a
   catch-all rule → *Send to a Worker* → `costwarden-api`.
6. Resend: verify the `costwarden.com` sending domain (DKIM/SPF) for `MAIL_FROM`.
7. Stripe: create one product with two prices ($15/month, $120/year). Add a webhook to
   `https://costwarden.com/api/stripe/webhook` with events `checkout.session.completed` and
   `customer.subscription.created|updated|deleted`, and enable the Customer Portal.

## Known MVP limits
- No per-user cap on LLM calls. Add one before opening signups widely.
- No account-deletion endpoint yet.
- KPIs are per currency. The dashboard headline uses the largest currency and lists the others under it.
- `npm audit` reports a moderate issue in `css-what`, which comes in via Astro's build-time SVG
  optimizer. It affects the build only and ships nothing to the runtime.
