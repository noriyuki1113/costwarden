import PostalMime, { type Email } from 'postal-mime';
import type { Env, SubscriptionRow, UserRow } from '../env';
import { toIsoDate } from '../lib/dates';
import { cleanEmailBody, extractWithLlm, normalizeVendorKey, type Extraction } from '../lib/extract';
import { extractGmailConfirmation, isGmailForwardingConfirmation } from '../lib/gmail';
import { postSlack, sendEmail, slackEscape, slackLink } from '../lib/notify';
import { comparePrice } from '../lib/pricing';
import { inferNextRenewal } from '../lib/renewals';
import { gmailConfirmationEmail, priceHikeEmail, priceHikeText } from '../lib/templates';

/** The only parts of an email CostWarden ever looks at. The body never leaves this module. */
export interface ParsedEmail {
  from: string;
  subject: string;
  text: string;
  html: string;
  sentDate: string | null;
}

function addressOf(addr: Email['from']): string {
  if (!addr) return '';
  if (addr.address) return addr.name ? `${addr.name} <${addr.address}>` : addr.address;
  return addr.group?.[0]?.address ?? '';
}

export async function parseRawEmail(raw: string | ArrayBuffer | Uint8Array | ReadableStream<Uint8Array>): Promise<ParsedEmail> {
  const email = await PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' });
  let sentDate: string | null = null;
  if (email.date) {
    const d = new Date(email.date);
    if (!Number.isNaN(d.getTime())) sentDate = toIsoDate(d);
  }
  return { from: addressOf(email.from), subject: email.subject ?? '', text: email.text ?? '', html: email.html ?? '', sentDate };
}

/** A pasted email: if it has RFC 5322 headers parse it as MIME, otherwise treat it as plain text. */
export async function parsePastedEmail(pasted: string): Promise<ParsedEmail> {
  if (/^(from|subject|date|received|return-path|mime-version|delivered-to):/im.test(pasted.slice(0, 2000))) {
    const parsed = await parseRawEmail(pasted);
    if (parsed.text || parsed.html) return parsed;
  }
  const subject = pasted.match(/^subject:\s*(.+)$/im)?.[1]?.trim() ?? '';
  const from = pasted.match(/^from:\s*(.+)$/im)?.[1]?.trim() ?? '';
  return { from, subject, text: pasted, html: '', sentDate: null };
}

export type IngestResult =
  | { status: 'gmail_confirmation_relayed' }
  | { status: 'ignored'; reason: string }
  | { status: 'duplicate'; vendorName: string }
  | { status: 'recorded'; vendorName: string; amountCents: number; currency: string; diffPercent: number | null; priceHike: boolean };

/**
 * Full pipeline for one email: Gmail confirmation relay, LLM extraction, upsert, price-hike alert.
 * `parsed` is dropped once extraction returns; only the structured fields are stored.
 */
export async function ingestEmail(env: Env, user: UserRow, parsed: ParsedEmail, opts: { today?: string; extractor?: typeof extractWithLlm } = {}): Promise<IngestResult> {
  if (isGmailForwardingConfirmation(parsed)) {
    const c = extractGmailConfirmation(parsed);
    await sendEmail(env, gmailConfirmationEmail(user.email, { url: c.confirmationUrl, code: c.confirmationCode, requestedBy: c.requestedBy }));
    return { status: 'gmail_confirmation_relayed' };
  }

  const extractor = opts.extractor ?? extractWithLlm;
  let extraction: Extraction | null;
  {
    // Scope the body so nothing downstream can reach it.
    const body = cleanEmailBody(parsed.text, parsed.html);
    if (!body && !parsed.subject) return { status: 'ignored', reason: 'empty email' };
    extraction = await extractor(
      { apiUrl: env.LLM_API_URL, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL },
      { subject: parsed.subject.slice(0, 300), from: parsed.from.slice(0, 200), body, sentDate: parsed.sentDate },
    );
  }
  const sentDate = parsed.sentDate;
  // Discard the raw content: from here on only `extraction` is used.
  parsed.text = '';
  parsed.html = '';

  if (!extraction) return { status: 'ignored', reason: 'not a billing email' };
  return recordExtraction(env, user, extraction, opts.today ?? toIsoDate(new Date()), sentDate);
}

export async function recordExtraction(env: Env, user: UserRow, x: Extraction, todayIso: string, sentDate: string | null = null): Promise<IngestResult> {
  const vendorKey = normalizeVendorKey(x.vendorName);
  const billedAt = x.invoiceDate ?? sentDate ?? todayIso;
  const now = new Date().toISOString();

  const existing = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ? AND vendor_key = ?')
    .bind(user.id, vendorKey)
    .first<SubscriptionRow>();

  if (existing) {
    const dup = await env.DB.prepare('SELECT id FROM invoice_logs WHERE subscription_id = ? AND billed_at = ? AND amount_cents = ? LIMIT 1')
      .bind(existing.id, billedAt, x.amountCents)
      .first();
    if (dup) return { status: 'duplicate', vendorName: existing.vendor_name };
  }

  const latest = existing
    ? await env.DB.prepare('SELECT MAX(billed_at) AS latest FROM invoice_logs WHERE subscription_id = ?').bind(existing.id).first<{ latest: string | null }>()
    : null;
  // An older invoice imported after a newer one is logged, but must not rewind the current price.
  const isLatest = !latest?.latest || billedAt >= latest.latest;

  const comparison = existing && isLatest
    ? comparePrice(
        { amountCents: existing.last_amount_cents, currency: existing.currency, billingCycle: existing.billing_cycle },
        { amountCents: x.amountCents, currency: x.currency, billingCycle: x.billingCycle },
      )
    : { diffPercent: null, isHike: false };

  const nextRenewal = x.nextRenewalDate ?? inferNextRenewal(billedAt, x.billingCycle) ?? existing?.next_renewal_date ?? null;
  const subId = existing?.id ?? crypto.randomUUID();
  const logId = crypto.randomUUID();

  const statements: D1PreparedStatement[] = [];
  if (!existing) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO subscriptions (id, user_id, vendor_name, vendor_key, category, billing_cycle, last_amount_cents, currency, next_renewal_date, cancel_url, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      ).bind(subId, user.id, x.vendorName, vendorKey, x.category, x.billingCycle, x.amountCents, x.currency, nextRenewal, x.cancelUrl, now),
    );
  } else if (isLatest) {
    // A new charge on an archived subscription means it is still billing: surface it again.
    statements.push(
      env.DB.prepare(
        `UPDATE subscriptions SET vendor_name = ?, category = COALESCE(?, category), billing_cycle = ?, last_amount_cents = ?, currency = ?,
           next_renewal_date = ?, cancel_url = COALESCE(?, cancel_url), status = 'active', updated_at = ? WHERE id = ?`,
      ).bind(x.vendorName, x.category, x.billingCycle, x.amountCents, x.currency, nextRenewal, x.cancelUrl, now, subId),
    );
  }
  statements.push(
    env.DB.prepare('INSERT INTO invoice_logs (id, subscription_id, user_id, billed_at, amount_cents, currency, diff_percent, alert_sent) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
      .bind(logId, subId, user.id, billedAt, x.amountCents, x.currency, comparison.diffPercent),
  );
  await env.DB.batch(statements);

  if (comparison.isHike && existing && comparison.diffPercent !== null) {
    const hike = {
      vendorName: x.vendorName,
      previousCents: existing.last_amount_cents,
      newCents: x.amountCents,
      currency: x.currency,
      diffPercent: comparison.diffPercent,
      billingCycle: x.billingCycle,
      cancelUrl: x.cancelUrl ?? existing.cancel_url,
    };
    const [slackOk, emailOk] = await Promise.all([
      postSlack(user.slack_webhook_url, `:rotating_light: *Price hike* — ${slackEscape(priceHikeText(hike))}${hike.cancelUrl ? ` ${slackLink(hike.cancelUrl, 'Manage plan')}` : ''}`),
      sendEmail(env, priceHikeEmail(user.email, hike, env.APP_URL)),
    ]);
    if (slackOk || emailOk) await env.DB.prepare('UPDATE invoice_logs SET alert_sent = 1 WHERE id = ?').bind(logId).run();
  }

  return {
    status: 'recorded',
    vendorName: x.vendorName,
    amountCents: x.amountCents,
    currency: x.currency,
    diffPercent: comparison.diffPercent,
    priceHike: comparison.isHike,
  };
}
