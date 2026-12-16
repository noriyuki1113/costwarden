import { app } from './app';
import type { Env } from './env';
import { isEntitled } from './lib/entitlement';
import { extractGmailConfirmation, isGmailForwardingConfirmation } from './lib/gmail';
import { sendEmail } from './lib/notify';
import { gmailConfirmationEmail } from './lib/templates';
import { ingestEmail, parseRawEmail } from './services/ingest';
import { runDailyReminders } from './services/reminders';
import { findUserByRecipient } from './services/users';

/** Cloudflare Email Routing rejects messages above this anyway; be explicit. */
const MAX_EMAIL_BYTES = 25 * 1024 * 1024;

export default {
  fetch: app.fetch,

  /** Email Routing catch-all for *@bills.costwarden.com */
  async email(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext): Promise<void> {
    const user = await findUserByRecipient(env, message.to);
    if (!user) {
      message.setReject('Unknown CostWarden forwarding address');
      return;
    }
    if (message.rawSize > MAX_EMAIL_BYTES) {
      message.setReject('Message too large');
      return;
    }

    const parsed = await parseRawEmail(message.raw);

    // Gmail confirmation is always relayed, even after a trial ends, so setup never gets stuck.
    if (isGmailForwardingConfirmation(parsed)) {
      const conf = extractGmailConfirmation(parsed);
      ctx.waitUntil(sendEmail(env, gmailConfirmationEmail(user.email, { url: conf.confirmationUrl, code: conf.confirmationCode, requestedBy: conf.requestedBy })));
      return;
    }
    if (!isEntitled(user)) return; // accepted and dropped: no processing without a plan

    try {
      const result = await ingestEmail(env, user, parsed);
      console.log(JSON.stringify({ event: 'email_ingested', user: user.id, status: result.status }));
    } catch (err) {
      // Accept the message anyway: bouncing a forwarded invoice would confuse the user's mail provider.
      console.error('Email ingestion failed', err);
    }
  },

  /** Daily at 00:00 UTC */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runDailyReminders(env).then((r) => console.log(JSON.stringify({ event: 'daily_reminders', ...r }))),
    );
  },
} satisfies ExportedHandler<Env>;
