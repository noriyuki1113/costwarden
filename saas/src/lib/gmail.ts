/**
 * Gmail sends a confirmation email to the forwarding address before it will forward anything.
 * Nobody can read {token}@bills.costwarden.com, so we detect that email and relay the
 * confirmation link/code to the user's own address.
 */
export interface MinimalEmail {
  from: string | null | undefined;
  subject: string | null | undefined;
  text: string | null | undefined;
  html?: string | null | undefined;
}

export interface GmailConfirmation {
  confirmationUrl: string | null;
  confirmationCode: string | null;
  /** The Gmail account that asked to forward, when Gmail states it. */
  requestedBy: string | null;
}

const GMAIL_FORWARDING_SENDER = 'forwarding-noreply@google.com';
const CONFIRM_URL_RE = /https:\/\/(?:mail-settings\.google\.com|mail\.google\.com|isolated\.mail\.google\.com)\/mail\/(?:u\/\d+\/)?vf-[^\s"'<>)\]]+/i;
const SUBJECT_RE = /gmail forwarding confirmation/i;

export function isGmailForwardingConfirmation(email: MinimalEmail): boolean {
  const from = (email.from ?? '').toLowerCase();
  if (from.includes(GMAIL_FORWARDING_SENDER)) return true;
  const body = `${email.text ?? ''}\n${email.html ?? ''}`;
  return SUBJECT_RE.test(email.subject ?? '') && CONFIRM_URL_RE.test(body);
}

export function extractGmailConfirmation(email: MinimalEmail): GmailConfirmation {
  const body = `${email.text ?? ''}\n${email.html ?? ''}`;
  const urlMatch = body.match(CONFIRM_URL_RE);
  const confirmationUrl = urlMatch ? urlMatch[0].replace(/&amp;/g, '&').replace(/[.,;]+$/, '') : null;

  const subject = email.subject ?? '';
  const code =
    subject.match(/\(#\s*(\d{6,})\)/)?.[1] ??
    body.match(/confirmation code:?\s*(\d{6,})/i)?.[1] ??
    null;

  const requestedBy =
    subject.match(/receive mail from\s+([^\s]+@[^\s]+)/i)?.[1] ??
    body.match(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\s+has requested to automatically forward/i)?.[1] ??
    null;

  return { confirmationUrl, confirmationCode: code, requestedBy };
}
