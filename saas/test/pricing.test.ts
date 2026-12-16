import { describe, expect, it } from 'vitest';
import { comparePrice, percentChange, PRICE_HIKE_THRESHOLD_PERCENT, type Charge } from '../src/lib/pricing';

const monthly = (amountCents: number, currency = 'USD'): Charge => ({ amountCents, currency, billingCycle: 'monthly' });

describe('price-hike detection (>= 15%)', () => {
  it('uses a 15% threshold', () => {
    expect(PRICE_HIKE_THRESHOLD_PERCENT).toBe(15);
  });

  it('flags an increase of exactly 15%', () => {
    expect(comparePrice(monthly(2000), monthly(2300))).toEqual({ diffPercent: 15, isHike: true });
  });

  it('flags exactly 15% even where floating point would round below it', () => {
    // 1999 * 1.15 = 2298.85; 2299 is +15.0075%. 20 -> 23 cents is exactly 15% (0.15 is inexact in binary).
    expect(comparePrice(monthly(20), monthly(23)).isHike).toBe(true);
    expect(comparePrice(monthly(1999), monthly(2299)).isHike).toBe(true);
  });

  it('does not flag an increase just under 15%', () => {
    const r = comparePrice(monthly(10000), monthly(11499));
    expect(r.isHike).toBe(false);
    expect(r.diffPercent).toBe(14.99);
  });

  it('flags large increases and reports the percentage', () => {
    expect(comparePrice(monthly(1200), monthly(1600))).toEqual({ diffPercent: 33.33, isHike: true });
  });

  it('does not flag unchanged or lower prices', () => {
    expect(comparePrice(monthly(1500), monthly(1500))).toEqual({ diffPercent: 0, isHike: false });
    expect(comparePrice(monthly(1500), monthly(1000))).toEqual({ diffPercent: -33.33, isHike: false });
  });

  it('works for yearly plans', () => {
    const r = comparePrice({ amountCents: 12000, currency: 'USD', billingCycle: 'yearly' }, { amountCents: 14400, currency: 'USD', billingCycle: 'yearly' });
    expect(r).toEqual({ diffPercent: 20, isHike: true });
  });

  it('has no baseline for the first invoice', () => {
    expect(comparePrice(null, monthly(1500))).toEqual({ diffPercent: null, isHike: false });
  });

  it('ignores currency changes', () => {
    expect(comparePrice(monthly(1000, 'USD'), monthly(2000, 'EUR'))).toEqual({ diffPercent: null, isHike: false });
  });

  it('treats currency codes case-insensitively', () => {
    expect(comparePrice(monthly(1000, 'usd'), monthly(2000, 'USD')).isHike).toBe(true);
  });

  it('ignores billing-cycle changes (trial -> monthly, monthly -> yearly)', () => {
    expect(comparePrice({ amountCents: 0, currency: 'USD', billingCycle: 'trial' }, monthly(2000)).isHike).toBe(false);
    expect(comparePrice(monthly(1000), { amountCents: 10000, currency: 'USD', billingCycle: 'yearly' }).isHike).toBe(false);
  });

  it('ignores one-time purchases', () => {
    const one = (a: number): Charge => ({ amountCents: a, currency: 'USD', billingCycle: 'one_time' });
    expect(comparePrice(one(1000), one(5000)).isHike).toBe(false);
  });

  it('ignores a zero previous amount (free tier -> paid)', () => {
    expect(comparePrice(monthly(0), monthly(900))).toEqual({ diffPercent: null, isHike: false });
  });

  it('percentChange rounds to 2 decimals', () => {
    expect(percentChange(300, 400)).toBe(33.33);
    expect(percentChange(0, 400)).toBeNull();
  });
});
