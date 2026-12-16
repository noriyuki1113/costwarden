import { describe, expect, it } from 'vitest';
import { generateForwardingToken, hmacSha256Hex, isForwardingToken } from '../src/lib/crypto';
import { isEntitled } from '../src/lib/entitlement';
import { computeKpis } from '../src/lib/kpis';
import { isSlackWebhookUrl } from '../src/lib/notify';
import { mapStripeStatus, verifyStripeSignature } from '../src/lib/stripe';
import { escapeHtml } from '../src/lib/templates';

describe('forwarding tokens', () => {
  it('are 8 lowercase unambiguous characters', () => {
    for (let i = 0; i < 200; i++) {
      const t = generateForwardingToken();
      expect(isForwardingToken(t)).toBe(true);
      expect(t).not.toMatch(/[01ilo]/);
    }
  });
});

describe('KPIs', () => {
  it('computes monthly and annualized spend, and 30-day renewals', () => {
    const k = computeKpis(
      [
        { billing_cycle: 'monthly', last_amount_cents: 2000, currency: 'USD', next_renewal_date: '2026-12-20', status: 'active' },
        { billing_cycle: 'yearly', last_amount_cents: 12000, currency: 'USD', next_renewal_date: '2027-01-10', status: 'active' },
        { billing_cycle: 'yearly', last_amount_cents: 9900, currency: 'USD', next_renewal_date: '2027-06-01', status: 'active' },
        { billing_cycle: 'one_time', last_amount_cents: 5000, currency: 'USD', next_renewal_date: null, status: 'active' },
        { billing_cycle: 'monthly', last_amount_cents: 9999, currency: 'USD', next_renewal_date: '2026-12-18', status: 'archived' },
      ],
      '2026-12-16',
    );
    expect(k.totals).toEqual([{ currency: 'USD', monthlyCents: 2000 + 1000 + 825, annualCents: 24000 + 12000 + 9900 }]);
    expect(k.upcomingRenewals30d).toBe(2);
    expect(k.activeCount).toBe(4);
  });
});

describe('entitlement', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  it('allows active and unexpired trials only', () => {
    expect(isEntitled({ subscription_status: 'active', trial_ends_at: null }, now)).toBe(true);
    expect(isEntitled({ subscription_status: 'trialing', trial_ends_at: '2026-12-20T00:00:00Z' }, now)).toBe(true);
    expect(isEntitled({ subscription_status: 'trialing', trial_ends_at: '2026-12-01T00:00:00Z' }, now)).toBe(false);
    expect(isEntitled({ subscription_status: 'past_due', trial_ends_at: null }, now)).toBe(false);
    expect(isEntitled({ subscription_status: 'canceled', trial_ends_at: null }, now)).toBe(false);
  });
});

describe('Stripe', () => {
  it('maps statuses', () => {
    expect(mapStripeStatus('trialing')).toBe('trialing');
    expect(mapStripeStatus('active')).toBe('active');
    expect(mapStripeStatus('unpaid')).toBe('past_due');
    expect(mapStripeStatus('incomplete_expired')).toBe('canceled');
  });

  it('verifies webhook signatures and rejects tampering and replay', async () => {
    const payload = '{"type":"customer.subscription.updated"}';
    const t = 1_800_000_000;
    const sig = await hmacSha256Hex('whsec_test', `${t}.${payload}`);
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, 'whsec_test', t)).toBe(true);
    expect(await verifyStripeSignature(payload + ' ', `t=${t},v1=${sig}`, 'whsec_test', t)).toBe(false);
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, 'whsec_other', t)).toBe(false);
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, 'whsec_test', t + 3600)).toBe(false);
    expect(await verifyStripeSignature(payload, null, 'whsec_test', t)).toBe(false);
  });
});

describe('input safety', () => {
  it('accepts only Slack incoming webhooks', () => {
    expect(isSlackWebhookUrl('https://hooks.slack.com/services/T000/B000/XXXX')).toBe(true);
    expect(isSlackWebhookUrl('http://hooks.slack.com/services/T000/B000/XXXX')).toBe(false);
    expect(isSlackWebhookUrl('https://hooks.slack.com.evil.test/services/x')).toBe(false);
    expect(isSlackWebhookUrl('https://169.254.169.254/latest')).toBe(false);
  });

  it('escapes vendor names in email HTML', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });
});
