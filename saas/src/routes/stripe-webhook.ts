import { Hono } from 'hono';
import type { Env } from '../env';
import { mapStripeStatus, verifyStripeSignature } from '../lib/stripe';

interface StripeEvent {
  type: string;
  data: { object: Record<string, unknown> };
}

export const stripeWebhook = new Hono<{ Bindings: Env }>();

stripeWebhook.post('/', async (c) => {
  const payload = await c.req.text();
  const valid = await verifyStripeSignature(payload, c.req.header('stripe-signature'), c.env.STRIPE_WEBHOOK_SECRET ?? '');
  if (!valid) return c.json({ error: 'Invalid signature' }, 400);

  const event = JSON.parse(payload) as StripeEvent;
  const obj = event.data.object;

  if (event.type === 'checkout.session.completed') {
    const userId = obj.client_reference_id as string | null;
    const customer = obj.customer as string | null;
    if (userId && customer) {
      await c.env.DB.prepare('UPDATE users SET stripe_customer_id = ? WHERE id = ?').bind(customer, userId).run();
    }
  }

  if (event.type.startsWith('customer.subscription.')) {
    const customer = obj.customer as string;
    const status = event.type === 'customer.subscription.deleted' ? 'canceled' : mapStripeStatus(String(obj.status));
    const trialEnd = typeof obj.trial_end === 'number' ? new Date(obj.trial_end * 1000).toISOString() : null;
    const userId = (obj.metadata as Record<string, string> | undefined)?.user_id;
    // Subscription events can arrive before checkout.session.completed, so fall back to metadata.
    const res = await c.env.DB.prepare(
      `UPDATE users SET subscription_status = ?, trial_ends_at = COALESCE(?, trial_ends_at), stripe_customer_id = COALESCE(stripe_customer_id, ?)
       WHERE stripe_customer_id = ? OR (? IS NOT NULL AND id = ?)`,
    ).bind(status, status === 'trialing' ? trialEnd : null, customer, customer, userId ?? null, userId ?? null).run();
    if (!res.meta.changes) console.warn(`Stripe event ${event.type} for unknown customer ${customer}`);
  }

  return c.json({ received: true });
});
