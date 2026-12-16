import type { Env } from '../env';

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends through Resend. Without RESEND_API_KEY (local dev) the email is printed to the console. */
export async function sendEmail(env: Env, email: OutgoingEmail): Promise<boolean> {
  if (!env.RESEND_API_KEY) {
    console.log(`[dev email] to=${email.to} subject=${email.subject}\n${email.text}`);
    return true;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
  });
  if (!res.ok) console.error(`Resend failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.ok;
}

/** Only real Slack incoming-webhook URLs are accepted, so the Worker can't be used to call arbitrary hosts. */
export function isSlackWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'hooks.slack.com' && url.pathname.startsWith('/services/');
  } catch {
    return false;
  }
}

export async function postSlack(webhookUrl: string | null | undefined, text: string): Promise<boolean> {
  if (!webhookUrl || !isSlackWebhookUrl(webhookUrl)) return false;
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, unfurl_links: false }),
    });
    return res.ok;
  } catch (err) {
    console.error('Slack webhook failed', err);
    return false;
  }
}

/** Escapes text for Slack mrkdwn. */
export function slackEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Slack `<url|label>` link with characters that would break the syntax percent-encoded. */
export function slackLink(url: string, label: string): string {
  const safe = url.replace(/\|/g, '%7C').replace(/</g, '%3C').replace(/>/g, '%3E');
  return `<${safe}|${slackEscape(label)}>`;
}
