import type { BillingCycle } from '../env';

/** A vendor raising the price by at least this many percent triggers an alert. */
export const PRICE_HIKE_THRESHOLD_PERCENT = 15;

export interface Charge {
  amountCents: number;
  currency: string;
  billingCycle: BillingCycle;
}

export interface PriceComparison {
  /** Percent change vs. the previous charge, rounded to 2 decimals; null when not comparable. */
  diffPercent: number | null;
  isHike: boolean;
}

/** Percent change from `previous` to `next`, or null when there is no meaningful baseline. */
export function percentChange(previousCents: number, nextCents: number): number | null {
  if (!Number.isFinite(previousCents) || !Number.isFinite(nextCents) || previousCents <= 0) return null;
  return Math.round(((nextCents - previousCents) / previousCents) * 10000) / 100;
}

/**
 * Compares a new charge with the previous one for the same vendor.
 * Only like-for-like charges are compared: same currency and same recurring cycle.
 * A trial converting to monthly, or monthly switching to yearly, is not a price hike.
 * The threshold check uses integer arithmetic so exactly 15% always counts.
 */
export function comparePrice(previous: Charge | null, next: Charge): PriceComparison {
  if (!previous) return { diffPercent: null, isHike: false };
  const comparable =
    previous.currency.toUpperCase() === next.currency.toUpperCase() &&
    previous.billingCycle === next.billingCycle &&
    (next.billingCycle === 'monthly' || next.billingCycle === 'yearly');
  if (!comparable) return { diffPercent: null, isHike: false };

  const diffPercent = percentChange(previous.amountCents, next.amountCents);
  if (diffPercent === null) return { diffPercent: null, isHike: false };

  const isHike =
    (next.amountCents - previous.amountCents) * 100 >= PRICE_HIKE_THRESHOLD_PERCENT * previous.amountCents;
  return { diffPercent, isHike };
}

/** Formats integer cents as a localized currency string, e.g. 1500 USD -> "$15.00". */
export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}
