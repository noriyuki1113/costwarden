import { Hono, type Context } from 'hono';
import type { SubscriptionRow } from '../env';
import { toIsoDate } from '../lib/dates';
import { isEntitled } from '../lib/entitlement';
import { computeKpis } from '../lib/kpis';
import { isSlackWebhookUrl, postSlack } from '../lib/notify';
import { stripeRequest } from '../lib/stripe';
import { ingestEmail, parsePastedEmail, parseRawEmail, type IngestResult } from '../services/ingest';
import { requireUser, type AppEnv } from './session';

const MAX_IMPORT_ITEMS = 10;
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export const api = new Hono<AppEnv>();
api.use('*', requireUser);

api.get('/me', (c) => {
  const u = c.get('user');
  return c.json({
    email: u.email,
    forwardingAddress: `${u.forwarding_token}@${c.env.FORWARDING_DOMAIN}`,
    subscriptionStatus: u.subscription_status,
    trialEndsAt: u.trial_ends_at,
    entitled: isEntitled(u),
    slackWebhookHint: u.slack_webhook_url ? `…${u.slack_webhook_url.slice(-6)}` : null,
    hasBillingAccount: Boolean(u.stripe_customer_id),
  });
});

api.get('/subscriptions', async (c) => {
  const u = c.get('user');
  const { results } = await c.env.DB.prepare(
    `SELECT s.*, (SELECT diff_percent FROM invoice_logs l WHERE l.subscription_id = s.id ORDER BY billed_at DESC, created_at DESC LIMIT 1) AS last_diff_percent
     FROM subscriptions s WHERE s.user_id = ? ORDER BY s.status ASC, s.next_renewal_date IS NULL, s.next_renewal_date ASC`,
  ).bind(u.id).all<SubscriptionRow & { last_diff_percent: number | null }>();
  return c.json({
    subscriptions: results.map(({ vendor_key: _k, user_id: _u, ...rest }) => rest),
    kpis: computeKpis(results, toIsoDate(new Date())),
  });
});

async function setStatus(c: Context<AppEnv>, id: string, status: 'active' | 'archived') {
  const res = await c.env.DB.prepare('UPDATE subscriptions SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind(status, new Date().toISOString(), id, c.get('user').id)
    .run();
  if (!res.meta.changes) return c.json({ error: 'Subscription not found.' }, 404);
  return c.json({ ok: true, status });
}
api.post('/subscriptions/:id/archive', (c) => setStatus(c, c.req.param('id'), 'archived'));
api.post('/subscriptions/:id/restore', (c) => setStatus(c, c.req.param('id'), 'active'));

api.put('/settings/slack', async (c) => {
  const { url } = await c.req.json<{ url?: string | null }>().catch(() => ({ url: undefined }));
  const value = typeof url === 'string' ? url.trim() : '';
  if (value && !isSlackWebhookUrl(value)) {
    return c.json({ error: 'Use a Slack incoming webhook URL that starts with https://hooks.slack.com/services/' }, 400);
  }
  await c.env.DB.prepare('UPDATE users SET slack_webhook_url = ? WHERE id = ?').bind(value || null, c.get('user').id).run();
  return c.json({ ok: true, slackWebhookHint: value ? `…${value.slice(-6)}` : null });
});

api.post('/settings/slack/test', async (c) => {
  const ok = await postSlack(c.get('user').slack_webhook_url, ':white_check_mark: CostWarden is connected. Price-hike and renewal alerts will post here.');
  return ok ? c.json({ ok: true }) : c.json({ error: 'Slack rejected the test message. Check the webhook URL.' }, 400);
});

/** Day-1 import: pasted email text and/or uploaded .eml files. Same pipeline as forwarded mail. */
api.post('/import', async (c) => {
  const user = c.get('user');
  if (!isEntitled(user)) return c.json({ error: 'Your trial has ended. Choose a plan to keep importing.' }, 402);

  const items: { name: string; load: () => Promise<Awaited<ReturnType<typeof parseRawEmail>>> }[] = [];
  const contentType = c.req.header('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.parseBody({ all: true });
    const files = ([] as unknown[]).concat(form.files ?? []).filter((f): f is File => f instanceof File);
    for (const f of files) {
      if (f.size > MAX_IMPORT_BYTES) return c.json({ error: `${f.name} is larger than 2 MB.` }, 413);
      items.push({ name: f.name, load: async () => parseRawEmail(new Uint8Array(await f.arrayBuffer())) });
    }
    if (typeof form.text === 'string' && form.text.trim()) items.push({ name: 'Pasted email', load: () => parsePastedEmail(form.text as string) });
  } else {
    const { text } = await c.req.json<{ text?: string }>().catch(() => ({ text: undefined }));
    if (typeof text === 'string' && text.trim()) {
      if (text.length > MAX_IMPORT_BYTES) return c.json({ error: 'Pasted text is larger than 2 MB.' }, 413);
      items.push({ name: 'Pasted email', load: () => parsePastedEmail(text) });
    }
  }
  if (items.length === 0) return c.json({ error: 'Paste an email or choose at least one .eml file.' }, 400);
  if (items.length > MAX_IMPORT_ITEMS) return c.json({ error: `Import up to ${MAX_IMPORT_ITEMS} emails at a time.` }, 400);

  const results: (IngestResult & { name: string })[] = [];
  for (const item of items) {
    try {
      results.push({ name: item.name, ...(await ingestEmail(c.env, user, await item.load())) });
    } catch (err) {
      console.error('Import failed', err);
      results.push({ name: item.name, status: 'ignored', reason: 'could not be read' });
    }
  }
  return c.json({ results });
});

api.post('/billing/checkout', async (c) => {
  const user = c.get('user');
  const { plan } = await c.req.json<{ plan?: string }>().catch(() => ({ plan: undefined }));
  const price = plan === 'yearly' ? c.env.STRIPE_PRICE_YEARLY : c.env.STRIPE_PRICE_MONTHLY;
  if (!c.env.STRIPE_SECRET_KEY || !price) return c.json({ error: 'Billing is not configured yet.' }, 503);

  // Keep the remaining free trial: card is collected now, first charge when the trial ends.
  // Stripe requires trial_end to be at least 48 hours away.
  const trialEndSec = user.trial_ends_at ? Math.floor(new Date(user.trial_ends_at).getTime() / 1000) : 0;
  const keepTrial = user.subscription_status === 'trialing' && trialEndSec > Date.now() / 1000 + 48 * 3600;

  const session = await stripeRequest<{ url: string }>(c.env.STRIPE_SECRET_KEY, 'checkout/sessions', {
    mode: 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': 1,
    success_url: `${c.env.APP_URL}/app?billing=success`,
    cancel_url: `${c.env.APP_URL}/app?billing=canceled`,
    client_reference_id: user.id,
    customer: user.stripe_customer_id ?? undefined,
    customer_email: user.stripe_customer_id ? undefined : user.email,
    'subscription_data[metadata][user_id]': user.id,
    'subscription_data[trial_end]': keepTrial ? trialEndSec : undefined,
    allow_promotion_codes: 'true',
  });
  return c.json({ url: session.url });
});

api.post('/billing/portal', async (c) => {
  const user = c.get('user');
  if (!c.env.STRIPE_SECRET_KEY) return c.json({ error: 'Billing is not configured yet.' }, 503);
  if (!user.stripe_customer_id) return c.json({ error: 'Choose a plan first.' }, 400);
  const session = await stripeRequest<{ url: string }>(c.env.STRIPE_SECRET_KEY, 'billing_portal/sessions', {
    customer: user.stripe_customer_id,
    return_url: `${c.env.APP_URL}/app`,
  });
  return c.json({ url: session.url });
});
