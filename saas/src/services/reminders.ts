import type { Env, SubscriptionRow, UserRow } from '../env';
import { toIsoDate } from '../lib/dates';
import { isEntitled } from '../lib/entitlement';
import { postSlack, sendEmail, slackEscape, slackLink } from '../lib/notify';
import { matchReminderWindow, reminderTargetDates, rollForwardRenewal, shouldSendReminder } from '../lib/renewals';
import { reminderLine, renewalDigestEmail, type ReminderItem } from '../lib/templates';

type Row = SubscriptionRow & Pick<UserRow, 'email' | 'slack_webhook_url' | 'subscription_status' | 'trial_ends_at'>;

/** Daily cron: roll stale renewal dates forward, then send one digest per user for 14-day and 3-day renewals. */
export async function runDailyReminders(env: Env, now = new Date()): Promise<{ users: number; reminders: number }> {
  const today = toIsoDate(now);

  const stale = await env.DB.prepare(
    `SELECT id, billing_cycle, next_renewal_date FROM subscriptions
     WHERE status = 'active' AND billing_cycle IN ('monthly','yearly') AND next_renewal_date IS NOT NULL AND next_renewal_date < ?`,
  ).bind(today).all<Pick<SubscriptionRow, 'id' | 'billing_cycle' | 'next_renewal_date'>>();
  const updates = stale.results.flatMap((s) => {
    const next = rollForwardRenewal(s.next_renewal_date!, s.billing_cycle, today);
    return next ? [env.DB.prepare('UPDATE subscriptions SET next_renewal_date = ? WHERE id = ?').bind(next, s.id)] : [];
  });
  if (updates.length) await env.DB.batch(updates);

  const targets = reminderTargetDates(today);
  const { results } = await env.DB.prepare(
    `SELECT s.*, u.email, u.slack_webhook_url, u.subscription_status, u.trial_ends_at
     FROM subscriptions s JOIN users u ON u.id = s.user_id
     WHERE s.status = 'active' AND s.next_renewal_date IN (?, ?)
     ORDER BY s.user_id, s.next_renewal_date`,
  ).bind(targets[14], targets[3]).all<Row>();

  const byUser = new Map<string, { row: Row; items: ReminderItem[] }>();
  for (const row of results) {
    if (!isEntitled(row, now)) continue;
    const window = matchReminderWindow(today, row.next_renewal_date);
    if (!window || !shouldSendReminder(row.billing_cycle, window)) continue;
    const entry = byUser.get(row.user_id) ?? { row, items: [] };
    entry.items.push({
      vendorName: row.vendor_name,
      amountCents: row.last_amount_cents,
      currency: row.currency,
      billingCycle: row.billing_cycle,
      renewalDate: row.next_renewal_date!,
      window,
      cancelUrl: row.cancel_url,
    });
    byUser.set(row.user_id, entry);
  }

  let reminders = 0;
  for (const { row, items } of byUser.values()) {
    reminders += items.length;
    const slackText = `:calendar: *Upcoming renewals*\n${items.map((i) => `• ${slackEscape(reminderLine(i))}${i.cancelUrl ? ` ${slackLink(i.cancelUrl, 'Manage')}` : ''}`).join('\n')}`;
    const results = await Promise.allSettled([
      postSlack(row.slack_webhook_url, slackText),
      sendEmail(env, renewalDigestEmail(row.email, items, env.APP_URL)),
    ]);
    for (const r of results) if (r.status === 'rejected') console.error('Reminder delivery failed', r.reason);
  }
  return { users: byUser.size, reminders };
}
