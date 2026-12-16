import { describe, expect, it, vi } from 'vitest';
import { cleanEmailBody, extractWithLlm, htmlToText, MAX_BODY_CHARS, normalizeExtraction, normalizeVendorKey, truncateSafely } from '../src/lib/extract';

const base = {
  is_billing: true, vendor_name: 'Vercel Inc.', category: 'Hosting & Infrastructure', amount: 20, currency: 'usd',
  billing_cycle: 'monthly', invoice_date: '2026-12-01', next_renewal_date: '2027-01-01', cancel_url: 'https://vercel.com/account/billing',
};

describe('LLM output normalization', () => {
  it('converts to cents and normalizes fields', () => {
    expect(normalizeExtraction(base)).toEqual({
      isBilling: true, vendorName: 'Vercel Inc.', category: 'Hosting & Infrastructure', amountCents: 2000, currency: 'USD',
      billingCycle: 'monthly', invoiceDate: '2026-12-01', nextRenewalDate: '2027-01-01', cancelUrl: 'https://vercel.com/account/billing',
    });
  });

  it('rounds float amounts safely', () => {
    expect(normalizeExtraction({ ...base, amount: 19.99 })!.amountCents).toBe(1999);
    expect(normalizeExtraction({ ...base, amount: 0.07 })!.amountCents).toBe(7); // 0.07 * 100 = 7.000000000000001
  });

  it('rejects non-billing, vendor-less or amount-less results', () => {
    expect(normalizeExtraction({ ...base, is_billing: false })).toBeNull();
    expect(normalizeExtraction({ ...base, vendor_name: '  ' })).toBeNull();
    expect(normalizeExtraction({ ...base, amount: null })).toBeNull();
    expect(normalizeExtraction(null)).toBeNull();
  });

  it('drops invalid dates, unknown categories and non-http cancel links', () => {
    const r = normalizeExtraction({ ...base, invoice_date: '2026-02-30', next_renewal_date: 'next month', category: 'Snacks', cancel_url: 'javascript:alert(1)' })!;
    expect(r.invoiceDate).toBeNull();
    expect(r.nextRenewalDate).toBeNull();
    expect(r.category).toBeNull();
    expect(r.cancelUrl).toBeNull();
  });

  it('matches vendors across spelling variants', () => {
    expect(normalizeVendorKey('Vercel Inc.')).toBe(normalizeVendorKey('vercel'));
    expect(normalizeVendorKey('Notion Labs, Inc')).toBe('notion labs');
  });
});

describe('email body cleaning', () => {
  it('converts html, keeping link targets', () => {
    expect(htmlToText('<p>Total: <b>$20.00</b></p><a href="https://x.test/cancel">Cancel</a>')).toContain('Cancel (https://x.test/cancel)');
  });

  it('truncates long bodies without splitting surrogate pairs', () => {
    const s = 'a'.repeat(9) + '😀';
    expect(truncateSafely(s, 10)).toBe('a'.repeat(9));
    expect(cleanEmailBody('x'.repeat(50_000), null).length).toBe(MAX_BODY_CHARS);
  });
});

describe('extractWithLlm', () => {
  it('sends a strict json_schema request and parses the answer', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(base) } }] })));
    const r = await extractWithLlm({ apiUrl: 'https://llm.test/v1/chat/completions', apiKey: 'k', model: 'm' }, { subject: 'Receipt', from: 'billing@vercel.com', body: 'Total $20', sentDate: null }, fetchFn as unknown as typeof fetch);
    expect(r?.amountCents).toBe(2000);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const sent = JSON.parse(init.body as string);
    expect(sent.response_format.type).toBe('json_schema');
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer k');
  });

  it('returns null on unparseable content', async () => {
    const fetchFn = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'not json' } }] }));
    expect(await extractWithLlm({ apiUrl: 'u', apiKey: 'k', model: 'm' }, { subject: '', from: '', body: '', sentDate: null }, fetchFn as typeof fetch)).toBeNull();
  });
});
