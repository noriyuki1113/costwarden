import { describe, expect, it } from 'vitest';
import { extractGmailConfirmation, isGmailForwardingConfirmation } from '../src/lib/gmail';

const realisticText = `jane.doe@gmail.com has requested to automatically forward mail to your email
address abcd2345@bills.costwarden.com.
Confirmation code: 712345678

To allow jane.doe@gmail.com to automatically forward mail to your address,
please click the link below to confirm the request:

https://mail-settings.google.com/mail/vf-%5BANGjdJ8abc%5D-xyz_123-AbC

If you click the link and it appears to be broken, please copy and paste it
into a new browser window.`;

const confirmation = {
  from: 'Gmail Team <forwarding-noreply@google.com>',
  subject: '(#712345678) Gmail Forwarding Confirmation - Receive Mail from jane.doe@gmail.com',
  text: realisticText,
};

describe('Gmail forwarding confirmation detection', () => {
  it('detects by sender address', () => {
    expect(isGmailForwardingConfirmation(confirmation)).toBe(true);
    expect(isGmailForwardingConfirmation({ from: 'forwarding-noreply@google.com', subject: '', text: '' })).toBe(true);
  });

  it('is case-insensitive on the sender', () => {
    expect(isGmailForwardingConfirmation({ ...confirmation, from: 'FORWARDING-NOREPLY@GOOGLE.COM' })).toBe(true);
  });

  it('detects by subject + confirmation link when the sender was rewritten', () => {
    expect(isGmailForwardingConfirmation({ ...confirmation, from: 'jane.doe@gmail.com' })).toBe(true);
  });

  it('detects links in the html part', () => {
    expect(
      isGmailForwardingConfirmation({
        from: 'someone@relay.example',
        subject: 'Gmail Forwarding Confirmation',
        text: '',
        html: '<a href="https://mail.google.com/mail/vf-%5Babc%5D-def">confirm</a>',
      }),
    ).toBe(true);
  });

  it('does not flag ordinary billing emails', () => {
    expect(isGmailForwardingConfirmation({ from: 'billing@vercel.com', subject: 'Your receipt from Vercel', text: 'Amount paid $20.00' })).toBe(false);
    expect(isGmailForwardingConfirmation({ from: 'no-reply@accounts.google.com', subject: 'Google Workspace invoice', text: 'https://mail.google.com/mail/u/0' })).toBe(false);
  });

  it('does not flag a subject match without a confirmation link (spoof attempt)', () => {
    expect(isGmailForwardingConfirmation({ from: 'evil@example.com', subject: 'Gmail Forwarding Confirmation', text: 'click https://evil.example/vf-x' })).toBe(false);
  });

  it('extracts the URL, code and requesting account', () => {
    expect(extractGmailConfirmation(confirmation)).toEqual({
      confirmationUrl: 'https://mail-settings.google.com/mail/vf-%5BANGjdJ8abc%5D-xyz_123-AbC',
      confirmationCode: '712345678',
      requestedBy: 'jane.doe@gmail.com',
    });
  });

  it('extracts the code from the body when the subject lacks it, and decodes &amp;', () => {
    const r = extractGmailConfirmation({
      from: 'forwarding-noreply@google.com',
      subject: 'Gmail Forwarding Confirmation',
      text: '',
      html: '<p>Confirmation code: 998877665</p><a href="https://mail.google.com/mail/vf-abc?x=1&amp;y=2">link</a>',
    });
    expect(r.confirmationCode).toBe('998877665');
    expect(r.confirmationUrl).toBe('https://mail.google.com/mail/vf-abc?x=1&y=2');
  });

  it('returns nulls when nothing is present', () => {
    expect(extractGmailConfirmation({ from: 'forwarding-noreply@google.com', subject: '', text: 'hello' })).toEqual({
      confirmationUrl: null,
      confirmationCode: null,
      requestedBy: null,
    });
  });
});
