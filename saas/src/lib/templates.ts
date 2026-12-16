import type { OutgoingEmail } from './notify';
import { formatMoney } from './pricing';
import type { ReminderWindow } from './renewals';

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function layout(title: string, inner: string): string {
  return `<!doctype html><html><body style="margin:0;background:#eef3ef;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1f2a2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #c9d6ce;border-radius:6px">
<tr><td style="padding:28px 32px">
<p style="margin:0 0 20px;font-weight:700;font-size:15px">CostWarden</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h1>
${inner}
</td></tr></table>
<p style="font-size:12px;color:#5b6b70;margin:16px 0 0">CostWarden reads billing emails you forward and never stores the email body.</p>
</td></tr></table></body></html>`;
}

const p = (html: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55">${html}</p>`;
const button = (href: string, label: string) =>
  `<p style="margin:20px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#1f2a2e;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:4px;font-weight:600">${escapeHtml(label)}</a></p>`;

export function magicLinkEmail(to: string, link: string): OutgoingEmail {
  return {
    to,
    subject: 'Sign in to CostWarden',
    html: layout('Sign in to CostWarden', p('Use this link to sign in. It works once and expires in 15 minutes.') + button(link, 'Sign in') + p(`<span style="color:#5b6b70;font-size:13px">If you didn't ask for this, ignore this email.</span>`)),
    text: `Sign in to CostWarden (link works once, expires in 15 minutes):\n${link}\n\nIf you didn't ask for this, ignore this email.`,
  };
}

export function gmailConfirmationEmail(to: string, opts: { url: string | null; code: string | null; requestedBy: string | null }): OutgoingEmail {
  const who = opts.requestedBy ? ` from ${escapeHtml(opts.requestedBy)}` : '';
  const parts = [p(`Gmail sent a confirmation to your CostWarden address before it starts forwarding${who}. Confirm it here to finish setup.`)];
  if (opts.url) parts.push(button(opts.url, 'Confirm forwarding in Gmail'));
  if (opts.code) parts.push(p(`Or enter this code in Gmail → Settings → Forwarding: <strong style="font-size:18px;letter-spacing:1px">${escapeHtml(opts.code)}</strong>`));
  parts.push(p('<span style="color:#5b6b70;font-size:13px">Only confirm if you started this forwarding setup yourself.</span>'));
  return {
    to,
    subject: 'Confirm Gmail forwarding to CostWarden',
    html: layout('Confirm Gmail forwarding', parts.join('')),
    text: [
      `Gmail sent a confirmation to your CostWarden address${opts.requestedBy ? ` from ${opts.requestedBy}` : ''}.`,
      opts.url ? `Confirm: ${opts.url}` : null,
      opts.code ? `Or enter code ${opts.code} in Gmail > Settings > Forwarding.` : null,
      'Only confirm if you started this forwarding setup yourself.',
    ].filter(Boolean).join('\n'),
  };
}

export interface PriceHikeInfo {
  vendorName: string;
  previousCents: number;
  newCents: number;
  currency: string;
  diffPercent: number;
  billingCycle: string;
  cancelUrl: string | null;
}

export function priceHikeText(h: PriceHikeInfo): string {
  return `${h.vendorName} raised your ${h.billingCycle} price by ${h.diffPercent.toFixed(1)}%: ${formatMoney(h.previousCents, h.currency)} → ${formatMoney(h.newCents, h.currency)}.`;
}

export function priceHikeEmail(to: string, h: PriceHikeInfo, appUrl: string): OutgoingEmail {
  const annualDelta = (h.newCents - h.previousCents) * (h.billingCycle === 'monthly' ? 12 : 1);
  const inner =
    p(`<strong>${escapeHtml(h.vendorName)}</strong> charged <strong>${formatMoney(h.newCents, h.currency)}</strong>, up from ${formatMoney(h.previousCents, h.currency)} last time (+${h.diffPercent.toFixed(1)}%).`) +
    p(`That's ${formatMoney(annualDelta, h.currency)} more per year if nothing changes.`) +
    (h.cancelUrl ? button(h.cancelUrl, `Manage ${h.vendorName} plan`) : '') +
    p(`<a href="${escapeHtml(appUrl)}/app" style="color:#1f2a2e">Open your dashboard</a>`);
  return {
    to,
    subject: `${h.vendorName} raised its price by ${h.diffPercent.toFixed(0)}%`,
    html: layout(`${h.vendorName} raised its price`, inner),
    text: `${priceHikeText(h)}\nThat's ${formatMoney(annualDelta, h.currency)} more per year.${h.cancelUrl ? `\nManage: ${h.cancelUrl}` : ''}\nDashboard: ${appUrl}/app`,
  };
}

export interface ReminderItem {
  vendorName: string;
  amountCents: number;
  currency: string;
  billingCycle: string;
  renewalDate: string;
  window: ReminderWindow;
  cancelUrl: string | null;
}

export function reminderLine(r: ReminderItem): string {
  const what = r.billingCycle === 'trial' ? 'trial ends' : 'renews';
  return `${r.vendorName} ${what} in ${r.window} days (${r.renewalDate}) for ${formatMoney(r.amountCents, r.currency)}${r.billingCycle === 'yearly' ? '/yr' : r.billingCycle === 'monthly' ? '/mo' : ''}.`;
}

export function renewalDigestEmail(to: string, items: ReminderItem[], appUrl: string): OutgoingEmail {
  const rows = items
    .map((r) => `<tr><td style="padding:10px 0;border-top:1px solid #e3ebe6;font-size:15px">${escapeHtml(reminderLine(r))}${r.cancelUrl ? `<br><a href="${escapeHtml(r.cancelUrl)}" style="color:#1f2a2e;font-size:13px">Manage or cancel</a>` : ''}</td></tr>`)
    .join('');
  const subject = items.length === 1 ? `${items[0].vendorName} renews in ${items[0].window} days` : `${items.length} renewals coming up`;
  return {
    to,
    subject,
    html: layout(subject, p('Decide now while you still can cancel or downgrade.') + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>` + p(`<br><a href="${escapeHtml(appUrl)}/app" style="color:#1f2a2e">Open your dashboard</a>`)),
    text: `${items.map((r) => `- ${reminderLine(r)}${r.cancelUrl ? ` Manage: ${r.cancelUrl}` : ''}`).join('\n')}\n\nDashboard: ${appUrl}/app`,
  };
}
